import { Lock, ShieldCheck } from 'lucide-react';

/**
 * Shared editorial split-panel rendered alongside public Member and Admin authentication forms.
 */
export function AuthEditorialPanel({
  eyebrow = 'Explainable Recovery Architecture',
  headlineTop,
  headlineBottom,
  description,
  bullets,
  footerText
}: {
  eyebrow?: string;
  headlineTop: string;
  headlineBottom: string;
  description: string;
  bullets: string[];
  footerText: string;
}) {
  return (
    <div className="hidden flex-col justify-between bg-[#241A3A] p-14 text-white lg:col-span-6 lg:flex">
      <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#EAE4FA]/80">
        {eyebrow}
      </div>

      <div className="max-w-md space-y-8">
        <h2 className="text-3xl font-bold leading-[1.18] tracking-[-0.03em] text-white">
          {headlineTop}
          <br />
          {headlineBottom}
        </h2>
        <p className="text-sm leading-relaxed text-[#EAE4FA]/85">{description}</p>

        <div className="space-y-4 border-t border-white/15 pt-6 text-sm text-[#EAE4FA]/90">
          {bullets.map((bullet, idx) => (
            <div key={bullet} className="flex items-start gap-3">
              {idx % 2 === 0 ? (
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#EAE4FA]" aria-hidden="true" />
              ) : (
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#EAE4FA]" aria-hidden="true" />
              )}
              <span>{bullet}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="text-xs text-[#EAE4FA]/70">{footerText}</div>
    </div>
  );
}
