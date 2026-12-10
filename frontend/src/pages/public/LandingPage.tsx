import { Link } from 'react-router-dom';
import { ArrowRight, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { BrandLogo } from '../../components/ui/Primitives';

const PRIMARY_LINK_SM =
  'inline-flex h-9 items-center justify-center gap-2 rounded-xl bg-[#6D3BE8] px-3.5 text-xs font-medium tracking-[-0.01em] text-white shadow-[0_1px_2px_rgba(36,26,58,0.12),0_4px_12px_rgba(109,59,232,0.18)] hover:bg-[#5B2FD1]';
const GHOST_LINK_SM =
  'inline-flex h-9 items-center justify-center gap-2 rounded-xl px-3.5 text-xs font-medium tracking-[-0.01em] text-[#64748B] hover:bg-[#F7F5FF] hover:text-[#241A3A]';
const PRIMARY_LINK_LG =
  'inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#6D3BE8] px-6 text-sm font-medium tracking-[-0.01em] text-white shadow-[0_1px_2px_rgba(36,26,58,0.12),0_4px_12px_rgba(109,59,232,0.18)] hover:bg-[#5B2FD1]';
const SECONDARY_LINK_LG =
  'inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[#EAE4FA] bg-white px-6 text-sm font-medium tracking-[-0.01em] text-[#241A3A] hover:border-[#6D3BE8]/40 hover:bg-[#F7F5FF]/70';

export function LandingPage() {
  const { user } = useAuth();
  const dashboardPath = user ? (user.role === 'ADMIN' ? '/admin' : '/app') : '/auth';

  return (
    <div className="min-h-screen bg-white text-[#241A3A]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-[#6D3BE8] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>

      {/* Minimal Architectural Header */}
      <header className="sticky top-0 z-30 border-b border-[#EAE4FA]/80 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-18 max-w-6xl items-center justify-between px-5 sm:px-8">
          <Link to="/" aria-label="TRACEBACK AI Home">
            <BrandLogo />
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-9 text-[13px] font-medium text-[#64748B] md:flex"
          >
            <a href="#workflow" className="hover:text-[#241A3A]">
              Workflow
            </a>
            <a href="#matching" className="hover:text-[#241A3A]">
              Explainable AI
            </a>
            <a href="#privacy" className="hover:text-[#241A3A]">
              Trust &amp; Privacy
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            {user ? (
              <Link to={dashboardPath} className={PRIMARY_LINK_SM}>
                Open Portal <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link to="/auth" className={GHOST_LINK_SM}>
                  Sign In
                </Link>
                <Link to="/auth?mode=register" className={PRIMARY_LINK_SM}>
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="main-content">
        {/* LEVEL 1 & 2 — HERO HEADLINE + STUDIO FOCAL VISUAL */}
        <section className="mx-auto max-w-6xl px-5 pb-20 pt-14 sm:px-8 lg:pb-28 lg:pt-20">
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-14">
            <div className="lg:col-span-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6D3BE8]">
                AI-Assisted Lost &amp; Found Recovery
              </p>

              <h1 className="mt-4 text-4xl font-bold tracking-[-0.035em] text-[#241A3A] sm:text-[52px] leading-[1.06]">
                Lost belongings,
                <br />
                <span className="text-[#6D3BE8]">faithfully traced.</span>
              </h1>

              <p className="mt-6 max-w-md text-base leading-[1.65] text-[#64748B]">
                Connect lost and found reports through structured Gemini image analysis, transparent
                signal matching, and private ownership verification reviewed by real administrators.
              </p>

              {/* LEVEL 4 — CLEAN CTA */}
              <div className="mt-9 flex flex-wrap items-center gap-3.5">
                <Link
                  to={user ? '/app/report-lost' : '/auth?mode=register'}
                  className={PRIMARY_LINK_LG}
                >
                  Report Lost Item <ArrowRight className="h-4 w-4" />
                </Link>
                <Link to={user ? '/app/report-found' : '/auth'} className={SECONDARY_LINK_LG}>
                  Report Found Item
                </Link>
              </div>

            <div className="mt-10 flex flex-wrap items-center gap-x-7 gap-y-2 border-t border-[#EAE4FA] pt-6 text-xs font-medium text-[#64748B]">
              <span className="flex items-center gap-2">
                <Lock className="h-3.5 w-3.5 text-[#6D3BE8]" />
                Private clues never exposed
              </span>
              <span className="flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 text-[#6D3BE8]" />
                Human-reviewed handovers
              </span>
            </div>
          </div>

          {/* Studio Hero Product Photography Frame */}
          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-3xl border border-[#EAE4FA] bg-[#F7F5FF]/40 shadow-[0_24px_60px_-28px_rgba(36,26,58,0.18)]">
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F7F5FF]">
                <img
                  src="/hero-studio-640.jpg"
                  srcSet="/hero-studio-640.jpg 640w, /hero-studio.jpg 1120w"
                  sizes="(max-width: 1024px) 100vw, 571px"
                  alt="Silver aluminum laptop, matte black cardholder, and purple geometric pin photographed on a clean architectural stone plinth"
                  width={1120}
                  height={630}
                  fetchPriority="high"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EAE4FA] bg-white px-6 py-4">
                <div>
                  <p className="text-xs font-semibold text-[#241A3A]">
                    Structured visual trace · Private clue verification
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#64748B]">
                    Illustrative recovery flow preview — similarity aids discovery, never proof of
                    ownership
                  </p>
                </div>
                <span className="rounded-lg bg-[#F7F5FF] px-2.5 py-1 text-[11px] font-semibold text-[#6D3BE8]">
                  Gemini + RLS
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* LEVEL 3 — SUPPORTING EDITORIAL WORKFLOW */}
      <section id="workflow" className="border-y border-[#EAE4FA] bg-[#FAFAFC] py-20 sm:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="max-w-xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6D3BE8]">
              Three-Stage Protocol
            </p>
            <h2 className="mt-2.5 text-2xl font-bold tracking-[-0.025em] text-[#241A3A] sm:text-3xl">
              Designed for clarity, restraint, and verifiable outcomes.
            </h2>
          </div>

          <div className="mt-12 grid gap-10 border-t border-[#EAE4FA] pt-10 md:grid-cols-3 md:gap-12">
            {[
              {
                num: '01',
                title: 'Report with Protected Evidence',
                desc: 'Lost owners submit a photograph alongside private verification facts stored in an isolated server-only table—never shown to finders.'
              },
              {
                num: '02',
                title: 'Inspect Transparent Signal Scores',
                desc: 'Gemini extracts visible attributes while deterministic scoring weights available description, characteristic, location, and time context.'
              },
              {
                num: '03',
                title: 'Verify Ownership & Handover',
                desc: 'Claimants answer tailored questions one at a time. Uncertain or disputed claims route to human administrators before handover.'
              }
            ].map((step) => (
              <div key={step.num}>
                <span className="text-xs font-semibold tabular-nums tracking-[0.08em] text-[#6D3BE8]">
                  {step.num}
                </span>
                <h3 className="mt-3 text-lg font-semibold tracking-[-0.015em] text-[#241A3A]">
                  {step.title}
                </h3>
                <p className="mt-2.5 text-sm leading-[1.65] text-[#64748B]">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* EXPLAINABLE AI & PRIVACY BOUNDARIES */}
      <section id="matching" className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-24">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="rounded-3xl border border-[#EAE4FA] bg-white p-8 sm:p-10">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6D3BE8]">
              Explainable Matching
            </p>
            <h2 className="mt-3 text-2xl font-bold tracking-[-0.025em] text-[#241A3A]">
              Honest signals over black-box certainty.
            </h2>
            <p className="mt-3 text-sm leading-[1.65] text-[#64748B]">
              Every candidate match exposes both supporting traits and conflicting evidence. When a
              signal such as vector image embeddings is unavailable, it is marked unavailable and
              weights normalize transparently across the remaining signals.
            </p>
            <div className="mt-7 divide-y divide-[#EAE4FA] border-t border-[#EAE4FA] text-sm">
              {[
                ['Structured visual attributes', 'Gemini schema-validated'],
                ['Conflicting & missing evidence', 'Explicitly surfaced'],
                ['Match certainty claim', 'Never presented as proof']
              ].map(([label, meta]) => (
                <div key={label} className="flex items-center justify-between py-3">
                  <span className="font-medium text-[#241A3A]">{label}</span>
                  <span className="text-xs text-[#64748B]">{meta}</span>
                </div>
              ))}
            </div>
          </div>

          <div id="privacy" className="rounded-3xl border border-[#EAE4FA] bg-[#F7F5FF] p-8 sm:p-10">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6D3BE8]">
              Security &amp; Accountability
            </p>
            <h2 className="mt-3 text-2xl font-bold tracking-[-0.025em] text-[#241A3A]">
              Private storage, RLS, and human review.
            </h2>
            <p className="mt-3 text-sm leading-[1.65] text-[#475569]">
              Photographs live inside private Supabase Storage buckets delivered via short-lived
              authorized URLs. Verification answers are rate-limited, evaluated server-side, and
              never allow AI alone to release an item.
            </p>
            <div className="mt-7 divide-y divide-[#EAE4FA] border-t border-[#EAE4FA] text-sm">
              {[
                ['Private item clues', 'Zero browser RLS access'],
                ['Role elevation', 'Server-verified profiles only'],
                ['Sensitive decisions', 'Append-only audit log']
              ].map(([label, meta]) => (
                <div key={label} className="flex items-center justify-between py-3">
                  <span className="font-medium text-[#241A3A]">{label}</span>
                  <span className="text-xs font-medium text-[#6D3BE8]">{meta}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Editorial Closing Band */}
      <section className="mx-auto max-w-6xl px-5 pb-20 sm:px-8">
        <div className="flex flex-col items-start justify-between gap-6 rounded-3xl bg-[#241A3A] px-8 py-10 text-white sm:flex-row sm:items-center sm:px-12">
          <div>
            <h2 className="text-2xl font-bold tracking-[-0.025em]">
              Ready to trace or return an item?
            </h2>
            <p className="mt-1.5 text-sm text-[#EAE4FA]/80">
              Start a lost or found report in under two minutes.
            </p>
          </div>
          <Link
            to={user ? dashboardPath : '/auth?mode=register'}
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-[#6D3BE8] px-6 text-sm font-semibold text-white hover:bg-[#5B2FD1]"
          >
            {user ? 'Go to Portal' : 'Get Started'} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#EAE4FA] bg-white py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 text-xs text-[#64748B] sm:flex-row sm:px-8">
          <BrandLogo />
          <p>TRACEBACK AI · Explainable Lost &amp; Found Recovery Platform</p>
        </div>
      </footer>
    </div>
  );
}
