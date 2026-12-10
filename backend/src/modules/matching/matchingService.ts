import type { DataRepository } from '../../repositories/types.js';
import type { ExtractedAttributes, MatchRecord } from '../../types/domain.js';
import { Errors } from '../../utils/errors.js';
import { ALGORITHM_VERSION, computeCandidateMatch } from './matchingEngine.js';

export class MatchingService {
  constructor(private readonly repo: DataRepository) {}

  async findCandidateMatches(
    reportType: 'lost' | 'found',
    reportId: string,
    providedAttributes: Partial<ExtractedAttributes> | null = null
  ): Promise<{ matchesCreated: number; matchesTotal: number; matches: MatchRecord[] }> {
    const settings = await this.repo.getPlatformSettings();
    const minScore = settings.min_candidate_match_score ?? 40;

    if (reportType === 'lost') {
      const lostReport = await this.repo.getLostReportById(reportId);
      if (!lostReport) throw Errors.notFound('Lost report not found.');
      if (['recovered', 'closed', 'suspended'].includes(lostReport.status)) {
        return { matchesCreated: 0, matchesTotal: 0, matches: [] };
      }

      const lostAnalysis =
        providedAttributes ??
        ((await this.repo.getLatestAnalysis('lost', lostReport.id))
          ?.extracted_attributes as Partial<ExtractedAttributes> | undefined) ??
        null;

      const { items: candidateFound } = await this.repo.listFoundReports({
        page: 1,
        limit: 100
      });

      const eligibleFound = candidateFound.filter(
        (f) =>
          f.user_id !== lostReport.user_id &&
          ['active', 'match_found', 'claim_pending'].includes(f.status)
      );

      const persisted: MatchRecord[] = [];
      let createdCount = 0;

      for (const foundReport of eligibleFound) {
        const foundAnalysis =
          ((await this.repo.getLatestAnalysis('found', foundReport.id))
            ?.extracted_attributes as Partial<ExtractedAttributes> | undefined) ?? null;

        const computed = computeCandidateMatch({
          lostReport,
          foundReport,
          lostAnalysis,
          foundAnalysis
        });

        if (computed.score < minScore) continue;

        const { match, created } = await this.repo.upsertMatch({
          lost_report_id: lostReport.id,
          found_report_id: foundReport.id,
          score: computed.score,
          score_breakdown: computed.score_breakdown,
          matching_attributes: computed.matching_attributes,
          conflicting_attributes: computed.conflicting_attributes,
          explanation: computed.explanation,
          algorithm_version: ALGORITHM_VERSION
        });

        persisted.push(match);
        if (created) {
          createdCount += 1;
          await this.notifyParticipantsOfMatch(lostReport.user_id, foundReport.user_id, match, lostReport.item_name);
          if (foundReport.status === 'active') {
            await this.repo.updateFoundReport(foundReport.id, { status: 'match_found' });
          }
        }
      }

      if (persisted.length > 0 && lostReport.status === 'active') {
        await this.repo.updateLostReport(lostReport.id, { status: 'match_found' });
      }

      return { matchesCreated: createdCount, matchesTotal: persisted.length, matches: persisted };
    }

    // Found report matching against active lost reports
    const foundReport = await this.repo.getFoundReportById(reportId);
    if (!foundReport) throw Errors.notFound('Found report not found.');
    if (['recovered', 'closed', 'suspended'].includes(foundReport.status)) {
      return { matchesCreated: 0, matchesTotal: 0, matches: [] };
    }

    const foundAnalysis =
      providedAttributes ??
      ((await this.repo.getLatestAnalysis('found', foundReport.id))
        ?.extracted_attributes as Partial<ExtractedAttributes> | undefined) ??
      null;

    const { items: candidateLost } = await this.repo.listLostReports({
      page: 1,
      limit: 100
    });

    const eligibleLost = candidateLost.filter(
      (l) =>
        l.user_id !== foundReport.user_id &&
        ['active', 'match_found', 'claim_pending'].includes(l.status)
    );

    const persisted: MatchRecord[] = [];
    let createdCount = 0;

    for (const lostReport of eligibleLost) {
      const lostAnalysis =
        ((await this.repo.getLatestAnalysis('lost', lostReport.id))
          ?.extracted_attributes as Partial<ExtractedAttributes> | undefined) ?? null;

      const computed = computeCandidateMatch({
        lostReport,
        foundReport,
        lostAnalysis,
        foundAnalysis
      });

      if (computed.score < minScore) continue;

      const { match, created } = await this.repo.upsertMatch({
        lost_report_id: lostReport.id,
        found_report_id: foundReport.id,
        score: computed.score,
        score_breakdown: computed.score_breakdown,
        matching_attributes: computed.matching_attributes,
        conflicting_attributes: computed.conflicting_attributes,
        explanation: computed.explanation,
        algorithm_version: ALGORITHM_VERSION
      });

      persisted.push(match);
      if (created) {
        createdCount += 1;
        await this.notifyParticipantsOfMatch(lostReport.user_id, foundReport.user_id, match, lostReport.item_name);
        if (lostReport.status === 'active') {
          await this.repo.updateLostReport(lostReport.id, { status: 'match_found' });
        }
      }
    }

    if (persisted.length > 0 && foundReport.status === 'active') {
      await this.repo.updateFoundReport(foundReport.id, { status: 'match_found' });
    }

    return { matchesCreated: createdCount, matchesTotal: persisted.length, matches: persisted };
  }

  private async notifyParticipantsOfMatch(
    lostUserId: string,
    foundUserId: string,
    match: MatchRecord,
    lostItemName: string
  ): Promise<void> {
    const scoreRounded = Math.round(match.score);
    await Promise.all([
      this.repo.createNotification({
        user_id: lostUserId,
        type: 'potential_match',
        title: `Potential Match Found (${scoreRounded}% score)`,
        body: `A found item report matches key signals for "${lostItemName}". Review the match breakdown and start ownership verification if it appears to be yours.`,
        related_entity_type: 'match',
        related_entity_id: match.id
      }),
      this.repo.createNotification({
        user_id: foundUserId,
        type: 'potential_match',
        title: `Potential Match Identified (${scoreRounded}% score)`,
        body: `Your found-item report has been paired as a candidate match. An owner may initiate verification soon.`,
        related_entity_type: 'match',
        related_entity_id: match.id
      })
    ]);
  }
}
