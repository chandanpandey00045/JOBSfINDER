/** Pure rules for what may happen to an application. */
import type { ApplicationStatus, SubmissionState } from "@/generated/prisma/client";

interface State {
  status: ApplicationStatus;
  submissionState: SubmissionState;
}

const BEFORE_SUBMISSION: ApplicationStatus[] = ["SHORTLISTED", "READY_TO_APPLY", "APPLICATION_FAILED"];

/** Drafts can change until something has actually been handed to the user or a server. */
export const canEdit = (a: State) =>
  BEFORE_SUBMISSION.includes(a.status) && ["NOT_STARTED", "FAILED", "AWAITING_USER"].includes(a.submissionState);

export const canApprove = (a: State) => a.status === "READY_TO_APPLY" && a.submissionState === "NOT_STARTED";

/** The user can only confirm something that went out, or may have. */
export const canConfirm = (a: State) =>
  BEFORE_SUBMISSION.includes(a.status) && ["AWAITING_USER", "SENT_UNCONFIRMED", "UNKNOWN"].includes(a.submissionState);

export const canReportFailure = canConfirm;

export const isSubmitted = (a: State) => a.submissionState === "CONFIRMED";

/** Later stages can be set only after the application is known to have been submitted. */
export const canSetPipelineStatus = (a: State, next: ApplicationStatus) =>
  isSubmitted(a) && !BEFORE_SUBMISSION.includes(next) && next !== "DISCOVERED";

export const canRemove = (a: State) => BEFORE_SUBMISSION.includes(a.status) && ["NOT_STARTED", "FAILED", "AWAITING_USER"].includes(a.submissionState);
