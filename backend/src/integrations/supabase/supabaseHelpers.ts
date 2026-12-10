import type { PlatformAnalyticsSummary } from '../../repositories/types.js';

const EXTENSION_MIME_MAP: Array<[string, string]> = [
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
  ['.avif', 'image/avif'],
  ['.bmp', 'image/bmp'],
  ['.heic', 'image/heic'],
  ['.heif', 'image/heif']
];

/**
 * Infers an image MIME type from a private storage object path.
 */
export function mimeFromPath(objectPath: string): string {
  const lower = objectPath.toLowerCase();
  for (const [ext, mime] of EXTENSION_MIME_MAP) {
    if (lower.endsWith(ext)) {
      return mime;
    }
  }
  return 'image/jpeg';
}

/**
 * Strips SQL wildcard metacharacters (`%`, `_`) from PostgREST ILIKE search terms.
 */
export function sanitizeSearchTerm(search: string): string {
  return search.replace(/[%_]/g, '');
}

/**
 * Aggregates raw database rows into dashboard/analytics metrics, category distributions, and trends.
 */
export function buildPlatformAnalyticsSummary(params: {
  lostRows: Array<{ category: string; status: string; created_at: string }>;
  foundRows: Array<{ category: string; status: string; created_at: string }>;
  matchRows: Array<{ status: string; created_at: string }>;
  verRows: Array<{ status: string; created_at: string }>;
  recRows: Array<{ status: string; created_at: string; completed_at: string | null }>;
}): PlatformAnalyticsSummary {
  const { lostRows, foundRows, matchRows, verRows, recRows } = params;

  const catCounts = new Map<string, number>();
  const trendMap = new Map<string, { lost: number; found: number }>();

  for (const r of lostRows) {
    const cat = r.category.toLowerCase();
    catCounts.set(cat, (catCounts.get(cat) ?? 0) + 1);
    const day = r.created_at.slice(0, 10);
    const cur = trendMap.get(day) ?? { lost: 0, found: 0 };
    cur.lost += 1;
    trendMap.set(day, cur);
  }

  for (const r of foundRows) {
    const cat = r.category.toLowerCase();
    catCounts.set(cat, (catCounts.get(cat) ?? 0) + 1);
    const day = r.created_at.slice(0, 10);
    const cur = trendMap.get(day) ?? { lost: 0, found: 0 };
    cur.found += 1;
    trendMap.set(day, cur);
  }

  const matchStatusMap = new Map<string, number>();
  for (const m of matchRows) {
    matchStatusMap.set(m.status, (matchStatusMap.get(m.status) ?? 0) + 1);
  }

  const verStatusMap = new Map<string, number>();
  for (const v of verRows) {
    verStatusMap.set(v.status, (verStatusMap.get(v.status) ?? 0) + 1);
  }

  const recTrendMap = new Map<string, number>();
  for (const rec of recRows) {
    const day = (rec.completed_at ?? rec.created_at).slice(0, 10);
    recTrendMap.set(day, (recTrendMap.get(day) ?? 0) + 1);
  }

  return {
    total_reports: lostRows.length + foundRows.length,
    total_lost_reports: lostRows.length,
    total_found_reports: foundRows.length,
    potential_matches: matchRows.length,
    pending_verifications: verRows.filter((v) =>
      ['in_progress', 'more_information_required', 'review_required'].includes(v.status)
    ).length,
    active_recoveries: recRows.filter((r) =>
      ['pending', 'arranged', 'handed_over', 'disputed'].includes(r.status)
    ).length,
    recovered_items: recRows.filter((r) => ['recovered', 'closed'].includes(r.status)).length,
    reports_by_category: Array.from(catCounts.entries()).map(([category, count]) => ({
      category,
      count
    })),
    reports_trend: Array.from(trendMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, vals]) => ({ date, ...vals })),
    recovery_trend: Array.from(recTrendMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, count]) => ({ date, count })),
    match_outcomes: Array.from(matchStatusMap.entries()).map(([status, count]) => ({
      status,
      count
    })),
    verification_outcomes: Array.from(verStatusMap.entries()).map(([status, count]) => ({
      status,
      count
    }))
  };
}
