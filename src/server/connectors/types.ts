import type { EmploymentValue, WorkModeValue } from "../jobs/normalize";

export interface RawJob {
  externalId: string;
  title: string;
  company: string;
  url: string;
  applyUrl?: string | null;
  location?: string | null;
  /** Plain text or HTML. */
  description: string;
  companyLogoUrl?: string | null;
  workMode?: WorkModeValue;
  employmentType?: EmploymentValue;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryCurrency?: string | null;
  salaryText?: string | null;
  experienceMin?: number | null;
  experienceMax?: number | null;
  applyEmail?: string | null;
  postedAt?: string | number | Date | null;
  deadlineAt?: string | Date | null;
  tags?: string[];
}

export interface SearchQuery {
  titles: string[];
  locations: string[];
}

export interface FetchContext {
  config: Record<string, string>;
  secrets: Record<string, string>;
  query: SearchQuery;
}

export interface FetchResult {
  jobs: RawJob[];
  /** Problems with part of the request; non-empty means the connection is degraded. */
  warnings: string[];
  /** True when the source returns whole company boards that still need relevance filtering. */
  needsFilter: boolean;
}

export type Fetcher = (context: FetchContext) => Promise<FetchResult>;
