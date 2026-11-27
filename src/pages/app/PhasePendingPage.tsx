import { LinkButton } from '../../components/ui/Button';
import { NoticeBanner } from '../../components/ui/NoticeBanner';

interface PhasePendingPageProps {
  title: string;
  phaseLabel: string;
  description: string;
}

export function PhasePendingPage({ title, phaseLabel, description }: PhasePendingPageProps) {
  return (
    <div className="max-w-2xl space-y-6">
      <header className="space-y-1.5">
        <p className="text-xs font-medium text-blue-700">{phaseLabel}</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-950">{title}</h1>
      </header>

      <NoticeBanner variant="info" title={`Scheduled for ${phaseLabel}`}>
        {description}
      </NoticeBanner>

      <div className="flex flex-wrap gap-3">
        <LinkButton to="/dashboard" variant="primary" size="md">
          Return to Dashboard
        </LinkButton>
        <LinkButton to="/profile" variant="secondary" size="md">
          View Firestore Profile
        </LinkButton>
      </div>
    </div>
  );
}
