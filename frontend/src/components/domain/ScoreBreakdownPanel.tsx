import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import type { ScoreBreakdown } from '../../types/domain';

const SIGNAL_LABELS: Array<{ key: keyof ScoreBreakdown; label: string; weightPct: string }> = [
  { key: 'visual_similarity', label: 'Visual Embedding Similarity', weightPct: '40%' },
  { key: 'description_similarity', label: 'Description & Text Similarity', weightPct: '25%' },
  { key: 'item_characteristics', label: 'Item Characteristics (Gemini + User)', weightPct: '15%' },
  { key: 'location_proximity', label: 'Location Context', weightPct: '10%' },
  { key: 'time_proximity', label: 'Timestamp Proximity', weightPct: '10%' }
];

export function ScoreBreakdownPanel({
  breakdown,
  matchingAttributes,
  conflictingAttributes,
  explanation
}: {
  breakdown: ScoreBreakdown;
  matchingAttributes: string[];
  conflictingAttributes: string[];
  explanation: string | null;
}) {
  return (
    <div className="space-y-4">
      {explanation && (
        <div className="rounded-xl border border-[#EAE4FA] bg-[#F7F5FF] p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#6D3BE8]">
            <Info className="h-4 w-4" />
            AI Match Explanation (Not Proof of Ownership)
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-[#241A3A]">{explanation}</p>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-[#EAE4FA] bg-white p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
            Supporting Signals
          </h3>
          {matchingAttributes.length === 0 ? (
            <p className="mt-2 text-xs text-[#64748B]">No strong matching attributes recorded.</p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {matchingAttributes.map((attr) => (
                <li key={attr} className="flex items-start gap-2 text-sm text-[#241A3A]">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>{attr}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-[#EAE4FA] bg-white p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-700">
            Conflicts &amp; Uncertainty
          </h3>
          {conflictingAttributes.length === 0 ? (
            <p className="mt-2 text-xs text-[#64748B]">
              No explicit conflicts detected across reported fields.
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {conflictingAttributes.map((c) => (
                <li key={c} className="flex items-start gap-2 text-sm text-[#241A3A]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>{c}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-[#EAE4FA] bg-white p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
            Deterministic Signal Breakdown
          </h3>
          <span className="text-xs text-[#64748B]">Weights normalized over available signals</span>
        </div>
        <div className="mt-3 space-y-3">
          {SIGNAL_LABELS.map(({ key, label, weightPct }) => {
            const sig = breakdown[key];
            if (!sig) return null;
            return (
              <div key={key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#241A3A]">
                    {label}{' '}
                    <span className="text-[#64748B]">(base {weightPct})</span>
                  </span>
                  {sig.available && sig.score !== null ? (
                    <span className="font-semibold text-[#6D3BE8]">
                      {Math.round(sig.score)} / 100
                      {sig.normalized_weight
                        ? ` (${Math.round(sig.normalized_weight * 100)}% eff.)`
                        : ''}
                    </span>
                  ) : (
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
                      Unavailable
                    </span>
                  )}
                </div>
                {sig.available && sig.score !== null ? (
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#F7F5FF]">
                    <div
                      className="h-full rounded-full bg-[#6D3BE8]"
                      style={{ width: `${Math.min(100, Math.max(0, sig.score))}%` }}
                    />
                  </div>
                ) : (
                  <p className="text-[11px] text-[#64748B]">
                    {sig.reason ?? 'Signal unavailable for this report pair.'}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
