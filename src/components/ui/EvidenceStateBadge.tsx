import { AlertCircle, CheckCircle2, MinusCircle } from 'lucide-react';

export type EvidenceState = 'SUPPORTED' | 'CLAIMED_BUT_WEAK' | 'ABSENT';

interface EvidenceStateBadgeProps {
  state: EvidenceState;
  compact?: boolean;
}

const STATE_CONFIG: Record<
  EvidenceState,
  {
    label: string;
    shortLabel: string;
    classes: string;
    Icon: typeof CheckCircle2;
  }
> = {
  SUPPORTED: {
    label: 'SUPPORTED',
    shortLabel: 'Supported',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Icon: CheckCircle2,
  },
  CLAIMED_BUT_WEAK: {
    label: 'CLAIMED_BUT_WEAK',
    shortLabel: 'Claimed, weak evidence',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    Icon: AlertCircle,
  },
  ABSENT: {
    label: 'ABSENT',
    shortLabel: 'Not in supplied evidence',
    classes: 'bg-red-50 text-red-800 border-red-200',
    Icon: MinusCircle,
  },
};

export function EvidenceStateBadge({ state, compact = false }: EvidenceStateBadgeProps) {
  const { label, shortLabel, classes, Icon } = STATE_CONFIG[state];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0 ${classes}`}
      title={shortLabel}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="font-mono text-[11px] tracking-tight">{compact ? shortLabel : label}</span>
    </span>
  );
}
