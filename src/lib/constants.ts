export const APPLICATION_STATUSES = [
  "DISCOVERED",
  "SHORTLISTED",
  "READY_TO_APPLY",
  "APPLIED",
  "APPLICATION_FAILED",
  "ASSESSMENT_PENDING",
  "INTERVIEW_SCHEDULED",
  "REJECTED",
  "OFFER_RECEIVED",
] as const;
export type AppStatus = (typeof APPLICATION_STATUSES)[number];

export const STATUS_LABELS: Record<AppStatus, string> = {
  DISCOVERED: "Discovered",
  SHORTLISTED: "Shortlisted",
  READY_TO_APPLY: "Ready to Apply",
  APPLIED: "Applied",
  APPLICATION_FAILED: "Application Failed",
  ASSESSMENT_PENDING: "Assessment Pending",
  INTERVIEW_SCHEDULED: "Interview Scheduled",
  REJECTED: "Rejected",
  OFFER_RECEIVED: "Offer Received",
};

/** Statuses a user may set by hand once an application has been submitted. */
export const PIPELINE_STATUSES = [
  "APPLIED",
  "ASSESSMENT_PENDING",
  "INTERVIEW_SCHEDULED",
  "REJECTED",
  "OFFER_RECEIVED",
] as const satisfies readonly AppStatus[];

export const SUBMISSION_LABELS = {
  NOT_STARTED: "Not submitted",
  QUEUED: "Queued to send",
  SENDING: "Sending",
  AWAITING_USER: "Waiting for you to submit",
  SENT_UNCONFIRMED: "Sent, awaiting confirmation",
  CONFIRMED: "Confirmed",
  FAILED: "Failed",
  UNKNOWN: "Outcome unknown, please check",
} as const;

export const WORK_MODES = ["REMOTE", "HYBRID", "ONSITE", "UNKNOWN"] as const;
export const WORK_MODE_LABELS = { REMOTE: "Remote", HYBRID: "Hybrid", ONSITE: "On-site", UNKNOWN: "Not stated" } as const;

export const EMPLOYMENT_TYPES = ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP", "TEMPORARY", "UNKNOWN"] as const;
export const EMPLOYMENT_LABELS = {
  FULL_TIME: "Full-time",
  PART_TIME: "Part-time",
  CONTRACT: "Contract",
  INTERNSHIP: "Internship",
  TEMPORARY: "Temporary",
  UNKNOWN: "Not stated",
} as const;

export const FIELD_LABELS: Record<string, string> = {
  fullName: "Full name",
  email: "Email",
  phone: "Phone",
  location: "Current location",
  currentTitle: "Current title",
  currentCompany: "Current company",
  experienceYears: "Years of experience",
  noticePeriodDays: "Notice period (days)",
  currentSalary: "Current salary (annual)",
  expectedSalary: "Expected salary (annual)",
  linkedinUrl: "LinkedIn",
  githubUrl: "GitHub",
  portfolioUrl: "Portfolio",
  workAuthorization: "Work authorisation",
};

export const DEFAULT_TITLES = [
  "Data Engineer",
  "Junior Data Engineer",
  "Python Developer",
  "PySpark Developer",
  "SQL Developer",
  "Azure Data Engineer",
  "Databricks Developer",
];

export const DEFAULT_SKILLS = [
  "Python",
  "SQL",
  "PySpark",
  "Apache Spark",
  "Azure",
  "Azure Databricks",
  "Pandas",
  "MySQL",
  "Next.js",
  "Data Engineering",
];
