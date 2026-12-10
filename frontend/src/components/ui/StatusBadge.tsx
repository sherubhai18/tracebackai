const STATUS_STYLES: Record<
  string,
  { label: string; bg: string; text: string; dot: string }
> = {
  active: { label: 'Active', bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-500' },
  match_found: { label: 'Match Found', bg: 'bg-[#F7F5FF]', text: 'text-[#6D3BE8]', dot: 'bg-[#6D3BE8]' },
  claim_pending: { label: 'Claim Pending', bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-500' },
  recovered: { label: 'Recovered', bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-500' },
  closed: { label: 'Closed', bg: 'bg-slate-100', text: 'text-slate-700', dot: 'bg-slate-500' },
  suspended: { label: 'Suspended', bg: 'bg-red-50', text: 'text-red-700', dot: 'bg-red-500' },

  pending: { label: 'Pending', bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-500' },
  processing: { label: 'Analysing', bg: 'bg-[#F7F5FF]', text: 'text-[#6D3BE8]', dot: 'bg-[#6D3BE8]' },
  completed: { label: 'Completed', bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-500' },
  failed: { label: 'Failed', bg: 'bg-red-50', text: 'text-red-700', dot: 'bg-red-500' },
  retry_required: { label: 'Retry Needed', bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-500' },

  detected: { label: 'Potential Match', bg: 'bg-[#F7F5FF]', text: 'text-[#6D3BE8]', dot: 'bg-[#6D3BE8]' },
  reviewing: { label: 'In Review', bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-500' },
  accepted: { label: 'Accepted', bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-500' },
  rejected: { label: 'Rejected', bg: 'bg-red-50', text: 'text-red-700', dot: 'bg-red-500' },
  claim_in_progress: { label: 'Claim In Progress', bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-500' },

  submitted: { label: 'Submitted', bg: 'bg-[#F7F5FF]', text: 'text-[#6D3BE8]', dot: 'bg-[#6D3BE8]' },
  verification_pending: { label: 'In Verification', bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-500' },
  review_required: { label: 'Review Required', bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-500' },
  verification_supported: { label: 'Verification Supported', bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-500' },
  withdrawn: { label: 'Withdrawn', bg: 'bg-slate-100', text: 'text-slate-700', dot: 'bg-slate-500' },
  recovery_in_progress: { label: 'Recovery In Progress', bg: 'bg-[#F7F5FF]', text: 'text-[#6D3BE8]', dot: 'bg-[#6D3BE8]' },

  in_progress: { label: 'In Progress', bg: 'bg-[#F7F5FF]', text: 'text-[#6D3BE8]', dot: 'bg-[#6D3BE8]' },
  more_information_required: { label: 'More Info Needed', bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-500' },
  supported: { label: 'Verification Supported', bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-500' },
  unsuccessful: { label: 'Unsuccessful', bg: 'bg-red-50', text: 'text-red-700', dot: 'bg-red-500' },
  cancelled: { label: 'Cancelled', bg: 'bg-slate-100', text: 'text-slate-700', dot: 'bg-slate-500' },

  arranged: { label: 'Handover Arranged', bg: 'bg-[#F7F5FF]', text: 'text-[#6D3BE8]', dot: 'bg-[#6D3BE8]' },
  handed_over: { label: 'Handed Over', bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-500' },
  disputed: { label: 'Disputed', bg: 'bg-red-50', text: 'text-red-700', dot: 'bg-red-500' },
  restricted: { label: 'Restricted', bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-500' },
  disabled: { label: 'Disabled', bg: 'bg-red-50', text: 'text-red-700', dot: 'bg-red-500' }
};

export function StatusBadge({ status, labelOverride }: { status: string; labelOverride?: string }) {
  const style = STATUS_STYLES[status.toLowerCase()] ?? {
    label: status.replace(/_/g, ' '),
    bg: 'bg-slate-100',
    text: 'text-slate-700',
    dot: 'bg-slate-500'
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${style.bg} ${style.text}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      <span>{labelOverride ?? style.label}</span>
    </span>
  );
}

export function MatchScorePill({ score }: { score: number }) {
  const rounded = Math.round(score);
  const tone =
    rounded >= 80
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : rounded >= 60
        ? 'bg-[#F7F5FF] text-[#6D3BE8] border-[#EAE4FA]'
        : 'bg-amber-50 text-amber-700 border-amber-200';
  const band = rounded >= 80 ? 'High Potential Match' : rounded >= 60 ? 'Possible Match' : 'Low Signal Match';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${tone}`}
    >
      <span>{rounded}%</span>
      <span className="opacity-85">· {band}</span>
    </span>
  );
}
