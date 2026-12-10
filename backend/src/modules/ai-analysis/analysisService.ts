import type { AiService } from '../../integrations/gemini/client.js';
import type { DataRepository } from '../../repositories/types.js';
import type {
  ExtractedAttributes,
  FoundReportRecord,
  ItemAnalysisRecord,
  LostReportRecord
} from '../../types/domain.js';
import { Errors } from '../../utils/errors.js';
import { logEvent } from '../../utils/logger.js';
import type { MatchingService } from '../matching/matchingService.js';

export class AnalysisService {
  constructor(
    private readonly repo: DataRepository,
    private readonly ai: AiService,
    private readonly matchingService: MatchingService
  ) {}

  async analyzeReport(
    reportType: 'lost' | 'found',
    reportId: string,
    actorUserId: string
  ): Promise<{ analysis: ItemAnalysisRecord; matchesGenerated: number }> {
    const report =
      reportType === 'lost'
        ? await this.repo.getLostReportById(reportId)
        : await this.repo.getFoundReportById(reportId);

    if (!report) {
      throw Errors.notFound('Report not found.');
    }

    const updateStatus = async (status: 'processing' | 'completed' | 'retry_required' | 'failed') => {
      if (reportType === 'lost') {
        await this.repo.updateLostReport(reportId, { analysis_status: status });
      } else {
        await this.repo.updateFoundReport(reportId, { analysis_status: status });
      }
    };

    await updateStatus('processing');

    const imageData = await this.repo.downloadImageBytes(report.image_path);

    try {
      const output = await this.ai.analyzeItem({
        reportType,
        description: report.description,
        categoryHint: report.category,
        brandHint: report.brand,
        colourHint: report.colour,
        imageBytes: imageData?.buffer ?? null,
        mimeType: imageData?.mimeType ?? null
      });

      const analysis = await this.repo.createItemAnalysis({
        report_type: reportType,
        report_id: reportId,
        provider: 'gemini',
        model_name: output.modelName,
        extracted_attributes: output.attributes as unknown as Record<string, unknown>,
        uncertainty: output.attributes.uncertain_attributes,
        raw_response_metadata: output.metadata,
        status: 'completed',
        error_code: null
      });

      await updateStatus('completed');

      // Run matching automatically after analysis completes
      const matchResult = await this.matchingService.findCandidateMatches(
        reportType,
        reportId,
        output.attributes
      );

      await this.repo.createNotification({
        user_id: report.user_id,
        type: 'system',
        title: 'AI Item Analysis Completed',
        body: `Analysis finished for your ${reportType} report (${report.item_name ?? report.category}). ${
          matchResult.matchesCreated > 0
            ? `${matchResult.matchesCreated} potential candidate match(es) detected.`
            : 'We will notify you if a compatible counterpart is reported.'
        }`,
        related_entity_type: `${reportType}_report`,
        related_entity_id: reportId
      });

      return {
        analysis,
        matchesGenerated: matchResult.matchesTotal
      };
    } catch (err) {
      const code =
        err instanceof Error && 'code' in err ? String((err as { code: unknown }).code) : 'AI_PROVIDER_UNAVAILABLE';

      logEvent('warn', 'Report AI analysis failed; preserving original report for retry', {
        reportType,
        reportId,
        actorUserId,
        errorCode: code
      });

      await this.repo.createItemAnalysis({
        report_type: reportType,
        report_id: reportId,
        provider: 'gemini',
        model_name: null,
        extracted_attributes: {},
        uncertainty: ['AI analysis could not be completed; user fields remain intact.'],
        raw_response_metadata: { error_code: code },
        status: 'retry_required',
        error_code: code
      });

      await updateStatus('retry_required');

      // Still run deterministic text/context matching on user-entered fields so reporting never hits a dead end
      const fallbackResult = await this.matchingService.findCandidateMatches(reportType, reportId, null);

      return {
        analysis: (await this.repo.getLatestAnalysis(reportType, reportId))!,
        matchesGenerated: fallbackResult.matchesTotal
      };
    }
  }
}

export function extractAttributesSafe(
  analysis: ItemAnalysisRecord | null
): Partial<ExtractedAttributes> | null {
  if (!analysis || analysis.status !== 'completed') return null;
  const raw = analysis.extracted_attributes;
  if (!raw || typeof raw !== 'object') return null;
  return raw as Partial<ExtractedAttributes>;
}

export function sanitizeReportForViewer(
  report: LostReportRecord | FoundReportRecord,
  signedImageUrl: string | null,
  analysis: ItemAnalysisRecord | null
) {
  return {
    ...report,
    image_url: signedImageUrl,
    analysis_summary: analysis
      ? {
          status: analysis.status,
          model_name: analysis.model_name,
          extracted_attributes: analysis.extracted_attributes,
          uncertainty: analysis.uncertainty,
          created_at: analysis.created_at
        }
      : null
  };
}
