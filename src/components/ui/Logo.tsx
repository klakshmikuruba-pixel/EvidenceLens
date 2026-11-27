import { Link } from 'react-router-dom';

interface LogoProps {
  to?: string;
  size?: 'sm' | 'md';
}

export function Logo({ to = '/', size = 'md' }: LogoProps) {
  const iconSize = size === 'sm' ? 20 : 24;
  const textClass = size === 'sm' ? 'text-base' : 'text-lg';

  return (
    <Link
      to={to}
      className="inline-flex items-center gap-2.5 font-display font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:rounded-md"
      aria-label="EvidenceLens home"
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="2" y="2" width="20" height="20" rx="5" fill="#0F172A" />
        <path
          d="M7.5 8.5H16.5M7.5 12H13.5M7.5 15.5H11.5"
          stroke="#FFFFFF"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <circle cx="15.5" cy="14.5" r="2.75" stroke="#60A5FA" strokeWidth="1.75" />
      </svg>
      <span className={textClass}>EvidenceLens</span>
    </Link>
  );
}
