import { z } from "zod";
import { EMPLOYMENT_TYPES, WORK_MODES } from "./constants";

const password = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(128)
  .refine((v) => /[a-zA-Z]/.test(v) && /\d/.test(v), "Include at least one letter and one number");

const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email").max(190));

export const loginSchema = z.object({ email, password: z.string().min(1, "Enter your password").max(128) });
export const registerSchema = z.object({ name: z.string().trim().min(2, "Enter your name").max(100), email, password });
export const forgotSchema = z.object({ email });
export const resetSchema = z.object({ token: z.string().min(20).max(200), password });
export const changePasswordSchema = z.object({ current: z.string().max(128), password });

const optionalText = (max: number) => z.string().trim().max(max);
const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "Start with http:// or https://");

/** Number inputs arrive as strings from forms; empty means "not set". */
const optionalNumber = (min: number, max: number) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || (!Number.isNaN(Number(v)) && Number(v) >= min && Number(v) <= max), `Enter a number from ${min} to ${max}`);

export const profileSchema = z.object({
  name: z.string().trim().min(2).max(100),
  headline: optionalText(150),
  summary: optionalText(3000),
  phone: optionalText(30),
  location: optionalText(120),
  experienceYears: optionalNumber(0, 60),
  currentTitle: optionalText(120),
  currentCompany: optionalText(120),
  noticePeriodDays: optionalNumber(0, 365),
  currentSalary: optionalNumber(0, 1_000_000_000),
  expectedSalary: optionalNumber(0, 1_000_000_000),
  salaryCurrency: z.string().trim().length(3, "Three-letter code").toUpperCase(),
  linkedinUrl: optionalUrl,
  githubUrl: optionalUrl,
  portfolioUrl: optionalUrl,
  workAuthorization: optionalText(150),
  skills: optionalText(3000),
});
export type ProfileInput = z.input<typeof profileSchema>;

export const automationSchema = z.object({
  discoveryEnabled: z.boolean(),
  autoPrepare: z.boolean(),
  autoSubmitEmailApplications: z.boolean(),
  emailNotifications: z.boolean(),
  useResumeForSearch: z.boolean(),
  preferredTitles: optionalText(1000),
  preferredLocations: optionalText(500),
  workModes: z.array(z.enum(["REMOTE", "HYBRID", "ONSITE"])),
  expectedSalaryMin: optionalNumber(0, 1_000_000_000),
  experienceYears: optionalNumber(0, 60),
  minMatchScore: z.number().int().min(0).max(100),
  dailyApplyLimit: z.number().int().min(1).max(50),
  preferredResumeId: z.string().max(40),
  runHour: z.number().int().min(0).max(23),
  timezone: z.string().min(1).max(60),
}).refine((v) => v.useResumeForSearch || v.preferredTitles.length > 0, {
  message: "Add at least one job title, or use your resume",
  path: ["preferredTitles"],
});
export type AutomationInput = z.infer<typeof automationSchema>;

export const importJobSchema = z.object({
  url: z.string().trim().max(2000).pipe(z.url({ protocol: /^https?$/, error: "Enter the job's web address" })),
  title: z.string().trim().min(2, "Enter the job title").max(300),
  company: z.string().trim().min(1, "Enter the company").max(200),
  location: optionalText(300),
  workMode: z.enum(WORK_MODES),
  employmentType: z.enum(EMPLOYMENT_TYPES),
  salaryText: optionalText(200),
  applyEmail: z.union([z.literal(""), email]),
  deadline: z.union([z.literal(""), z.iso.date()]),
  description: z.string().trim().min(40, "Paste the job description (at least 40 characters)").max(40000),
});
export type ImportJobInput = z.input<typeof importJobSchema>;

export const draftSchema = z.object({
  resumeVersionId: z.string().min(1, "Choose a resume").max(40),
  coverLetter: z.string().trim().max(10000),
  method: z.enum(["ASSISTED", "EMAIL"]),
  fields: z.record(z.string().max(60), z.string().trim().max(500)),
});
export type DraftInput = z.infer<typeof draftSchema>;

export const idListSchema = z.array(z.string().min(1).max(40)).min(1, "Select at least one").max(50, "Select 50 or fewer");
