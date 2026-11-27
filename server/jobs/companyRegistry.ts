export interface VerifiedCompanyBoard {
  slug: string;
  name: string;
  ats: 'greenhouse' | 'lever';
  boardToken: string;
  boardUrl: string;
  indiaHub: boolean;
}

/**
 * Strictly allowlisted public company ATS job board endpoints verified live.
 * Using a fixed allowlist eliminates SSRF risks while giving users direct,
 * legitimate JSON access to real employer openings without web scraping.
 */
export const VERIFIED_COMPANY_BOARDS: readonly VerifiedCompanyBoard[] = [
  {
    slug: 'razorpay',
    name: 'Razorpay',
    ats: 'greenhouse',
    boardToken: 'razorpaysoftwareprivatelimited',
    boardUrl: 'https://job-boards.greenhouse.io/razorpaysoftwareprivatelimited',
    indiaHub: true,
  },
  {
    slug: 'meesho',
    name: 'Meesho',
    ats: 'lever',
    boardToken: 'meesho',
    boardUrl: 'https://jobs.lever.co/meesho',
    indiaHub: true,
  },
  {
    slug: 'cred',
    name: 'CRED',
    ats: 'lever',
    boardToken: 'cred',
    boardUrl: 'https://jobs.lever.co/cred',
    indiaHub: true,
  },
  {
    slug: 'stripe',
    name: 'Stripe',
    ats: 'greenhouse',
    boardToken: 'stripe',
    boardUrl: 'https://stripe.com/jobs',
    indiaHub: true,
  },
  {
    slug: 'mongodb',
    name: 'MongoDB',
    ats: 'greenhouse',
    boardToken: 'mongodb',
    boardUrl: 'https://www.mongodb.com/careers',
    indiaHub: true,
  },
  {
    slug: 'datadog',
    name: 'Datadog',
    ats: 'greenhouse',
    boardToken: 'datadog',
    boardUrl: 'https://careers.datadoghq.com',
    indiaHub: true,
  },
  {
    slug: 'rubrik',
    name: 'Rubrik',
    ats: 'greenhouse',
    boardToken: 'rubrik',
    boardUrl: 'https://www.rubrik.com/company/careers',
    indiaHub: true,
  },
  {
    slug: 'harness',
    name: 'Harness',
    ats: 'greenhouse',
    boardToken: 'harnessinc',
    boardUrl: 'https://www.harness.io/company/careers',
    indiaHub: true,
  },
  {
    slug: 'coinbase',
    name: 'Coinbase',
    ats: 'greenhouse',
    boardToken: 'coinbase',
    boardUrl: 'https://www.coinbase.com/careers',
    indiaHub: true,
  },
  {
    slug: 'gitlab',
    name: 'GitLab',
    ats: 'greenhouse',
    boardToken: 'gitlab',
    boardUrl: 'https://about.gitlab.com/jobs/',
    indiaHub: true,
  },
  {
    slug: 'twilio',
    name: 'Twilio',
    ats: 'greenhouse',
    boardToken: 'twilio',
    boardUrl: 'https://www.twilio.com/en-us/company/jobs',
    indiaHub: true,
  },
  {
    slug: 'airbnb',
    name: 'Airbnb',
    ats: 'greenhouse',
    boardToken: 'airbnb',
    boardUrl: 'https://careers.airbnb.com',
    indiaHub: true,
  },
  {
    slug: 'dropbox',
    name: 'Dropbox',
    ats: 'greenhouse',
    boardToken: 'dropbox',
    boardUrl: 'https://jobs.dropbox.com',
    indiaHub: true,
  },
  {
    slug: 'cloudflare',
    name: 'Cloudflare',
    ats: 'greenhouse',
    boardToken: 'cloudflare',
    boardUrl: 'https://www.cloudflare.com/careers/',
    indiaHub: false,
  },
  {
    slug: 'figma',
    name: 'Figma',
    ats: 'greenhouse',
    boardToken: 'figma',
    boardUrl: 'https://www.figma.com/careers/',
    indiaHub: false,
  },
];

/**
 * Default subset of India-focused / remote-friendly employer boards queried
 * during broad job search so live search stays fast and rate-friendly.
 */
export const DEFAULT_BROAD_SEARCH_BOARD_SLUGS: readonly string[] = [
  'razorpay',
  'meesho',
  'cred',
  'stripe',
  'mongodb',
  'rubrik',
  'harness',
];

export function findCompanyBoardBySlug(slugOrName: string): VerifiedCompanyBoard | undefined {
  const needle = slugOrName.trim().toLowerCase();
  if (!needle) return undefined;
  return VERIFIED_COMPANY_BOARDS.find(
    (b) =>
      b.slug === needle ||
      b.name.toLowerCase() === needle ||
      b.boardToken.toLowerCase() === needle
  );
}

export function findMatchingCompanyBoards(companyQuery: string): VerifiedCompanyBoard[] {
  const needle = companyQuery.trim().toLowerCase();
  if (!needle) return [...VERIFIED_COMPANY_BOARDS];
  return VERIFIED_COMPANY_BOARDS.filter(
    (b) =>
      b.name.toLowerCase().includes(needle) ||
      b.slug.includes(needle)
  );
}
