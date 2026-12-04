/** Client-safe catalogue of job sources. Fetching logic lives in src/server/connectors. */
export type PlatformCategory = "api" | "careers" | "assisted" | "manual";

export interface PlatformField {
  key: string;
  label: string;
  placeholder?: string;
  secret?: boolean;
  required?: boolean;
  help?: string;
}

export interface SearchTerms {
  title: string;
  location: string;
}

export interface PlatformInfo {
  key: string;
  name: string;
  category: PlatformCategory;
  color: string;
  mark: string;
  access: string;
  docsUrl?: string;
  fields: PlatformField[];
  minSyncMinutes: number;
  domains?: string[];
  searchUrl?: (terms: SearchTerms) => string;
}

const q = encodeURIComponent;
const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function assisted(
  key: string,
  name: string,
  color: string,
  mark: string,
  domains: string[],
  searchUrl: (t: SearchTerms) => string,
): PlatformInfo {
  return {
    key,
    name,
    color,
    mark,
    domains,
    searchUrl,
    category: "assisted",
    access: "No public job-seeker API. Search on the platform, import jobs here, and apply with assistance.",
    fields: [
      {
        key: "accountLabel",
        label: "Your profile URL or account email",
        placeholder: "For your reference only. Never enter a password.",
      },
    ],
    minSyncMinutes: 0,
  };
}

export const PLATFORMS: PlatformInfo[] = [
  assisted("linkedin", "LinkedIn", "#0a66c2", "in", ["linkedin.com", "lnkd.in"], (t) =>
    `https://www.linkedin.com/jobs/search/?keywords=${q(t.title)}&location=${q(t.location)}`),
  assisted("naukri", "Naukri.com", "#275df5", "N", ["naukri.com"], (t) =>
    `https://www.naukri.com/${slug(t.title)}-jobs${t.location ? `-in-${slug(t.location)}` : ""}`),
  assisted("indeed", "Indeed", "#2557a7", "id", ["indeed.com", "indeed.co.in"], (t) =>
    `https://in.indeed.com/jobs?q=${q(t.title)}&l=${q(t.location)}`),
  assisted("glassdoor", "Glassdoor", "#0caa41", "gd", ["glassdoor.com", "glassdoor.co.in"], (t) =>
    `https://www.glassdoor.co.in/Job/jobs.htm?sc.keyword=${q(`${t.title} ${t.location}`.trim())}`),
  assisted("foundit", "Foundit (Monster)", "#6e00be", "f", ["foundit.in", "monsterindia.com", "monster.com"], (t) =>
    `https://www.foundit.in/srp/results?query=${q(t.title)}&locations=${q(t.location)}`),
  assisted("wellfound", "Wellfound", "#111111", "W", ["wellfound.com", "angel.co"], (t) =>
    `https://wellfound.com/role/${slug(t.title)}`),
  assisted("instahyre", "Instahyre", "#1f8fff", "ih", ["instahyre.com"], () => "https://www.instahyre.com/search-jobs/"),
  assisted("cutshort", "Cutshort", "#7b2ff7", "cs", ["cutshort.io"], (t) =>
    `https://cutshort.io/jobs/${slug(t.title)}-jobs`),
  assisted("shine", "Shine", "#f47c20", "S", ["shine.com"], (t) =>
    `https://www.shine.com/job-search/${slug(t.title)}-jobs${t.location ? `-in-${slug(t.location)}` : ""}`),
  {
    key: "greenhouse",
    name: "Greenhouse boards",
    category: "api",
    color: "#24a47f",
    mark: "gh",
    access: "Official public Job Board API. Add the companies you want to follow.",
    docsUrl: "https://developers.greenhouse.io/job-board.html",
    fields: [{ key: "boards", label: "Company board tokens", placeholder: "gitlab, databricks", required: true, help: "The last part of boards.greenhouse.io/<token>. Separate with commas." }],
    minSyncMinutes: 30,
  },
  {
    key: "lever",
    name: "Lever postings",
    category: "api",
    color: "#3a3f47",
    mark: "lv",
    access: "Official public Postings API. Add the companies you want to follow.",
    docsUrl: "https://github.com/lever/postings-api",
    fields: [{ key: "boards", label: "Company site names", placeholder: "company-name", required: true, help: "The last part of jobs.lever.co/<name>. Separate with commas." }],
    minSyncMinutes: 30,
  },
  {
    key: "ashby",
    name: "Ashby boards",
    category: "api",
    color: "#4b3fbf",
    mark: "as",
    access: "Official public Job Posting API. Add the companies you want to follow.",
    docsUrl: "https://developers.ashbyhq.com/docs/public-job-posting-api",
    fields: [{ key: "boards", label: "Organisation names", placeholder: "company-name", required: true, help: "The last part of jobs.ashbyhq.com/<name>. Separate with commas." }],
    minSyncMinutes: 30,
  },
  {
    key: "adzuna",
    name: "Adzuna",
    category: "api",
    color: "#279b37",
    mark: "az",
    access: "Official API with a free key. Aggregates many sources, including India.",
    docsUrl: "https://developer.adzuna.com/",
    fields: [
      { key: "appId", label: "App ID", required: true, secret: true },
      { key: "appKey", label: "App key", required: true, secret: true },
      { key: "country", label: "Country code", placeholder: "in", help: "Two letters, for example in, gb or us." },
    ],
    minSyncMinutes: 60,
  },
  {
    key: "jooble",
    name: "Jooble",
    category: "api",
    color: "#0b66ff",
    mark: "jb",
    access: "Official API; request a key from Jooble.",
    docsUrl: "https://jooble.org/api/about",
    fields: [{ key: "apiKey", label: "API key", required: true, secret: true }],
    minSyncMinutes: 60,
  },
  {
    key: "remotive",
    name: "Remotive",
    category: "api",
    color: "#e4572e",
    mark: "rm",
    access: "Public remote-jobs API. Listings link back to Remotive. Synced at most every 6 hours.",
    docsUrl: "https://github.com/remotive-com/remote-jobs-api",
    fields: [],
    minSyncMinutes: 360,
  },
  {
    key: "careers",
    name: "Company career pages",
    category: "careers",
    color: "#0f766e",
    mark: "co",
    access: "Reads schema.org JobPosting data from public pages you list, respecting robots.txt.",
    fields: [{ key: "urls", label: "Career or job page URLs", placeholder: "https://example.com/careers/data-engineer", required: true, help: "Up to 10, separated with commas or new lines." }],
    minSyncMinutes: 60,
  },
];

export const MANUAL_PLATFORM: PlatformInfo = {
  key: "manual",
  name: "Added manually",
  category: "manual",
  color: "#64748b",
  mark: "+",
  access: "Jobs you added yourself.",
  fields: [],
  minSyncMinutes: 0,
};

export function getPlatform(key: string): PlatformInfo {
  return PLATFORMS.find((p) => p.key === key) ?? MANUAL_PLATFORM;
}

export function platformForUrl(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase();
    const match = PLATFORMS.find((p) => p.domains?.some((d) => host === d || host.endsWith(`.${d}`)));
    if (match) return match.key;
    if (host.endsWith("greenhouse.io")) return "greenhouse";
    if (host.endsWith("lever.co")) return "lever";
    if (host.endsWith("ashbyhq.com")) return "ashby";
  } catch {
    // Not a URL: treat as manual.
  }
  return "manual";
}
