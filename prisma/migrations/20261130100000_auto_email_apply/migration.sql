ALTER TABLE "Application"
ADD COLUMN "autoApproved" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "AutomationConfig"
ADD COLUMN "autoSubmitEmailApplications" BOOLEAN NOT NULL DEFAULT false;
