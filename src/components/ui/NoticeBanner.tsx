import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';

type NoticeVariant = 'info' | 'warning' | 'success' | 'error';

interface NoticeBannerProps {
  variant?: NoticeVariant;
  title?: string;
  children: ReactNode;
  className?: string;
}

const VARIANT_STYLES: Record<
  NoticeVariant,
  { container: string; iconColor: string; Icon: typeof Info }
> = {
  info: {
    container: 'bg-slate-50 border-slate-200 text-slate-800',
    iconColor: 'text-blue-700',
    Icon: Info,
  },
  warning: {
    container: 'bg-amber-50/80 border-amber-200 text-amber-950',
    iconColor: 'text-amber-700',
    Icon: AlertTriangle,
  },
  success: {
    container: 'bg-emerald-50/80 border-emerald-200 text-emerald-950',
    iconColor: 'text-emerald-700',
    Icon: CheckCircle2,
  },
  error: {
    container: 'bg-red-50/80 border-red-200 text-red-950',
    iconColor: 'text-red-700',
    Icon: XCircle,
  },
};

export function NoticeBanner({
  variant = 'info',
  title,
  children,
  className = '',
}: NoticeBannerProps) {
  const { container, iconColor, Icon } = VARIANT_STYLES[variant];
  const role = variant === 'error' ? 'alert' : 'status';

  return (
    <div
      role={role}
      aria-live="polite"
      className={`flex items-start gap-3 rounded-lg border p-4 text-sm leading-relaxed ${container} ${className}`.trim()}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1">
        {title && <p className="font-medium">{title}</p>}
        <div className="text-slate-700">{children}</div>
      </div>
    </div>
  );
}
