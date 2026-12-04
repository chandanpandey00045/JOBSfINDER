# Integrations

JobPilot uses official or publicly documented interfaces only. It does not scrape job
boards, automate their websites, handle their passwords, or work around CAPTCHAs.

## Automated discovery

| Source | Access | What you need |
|---|---|---|
| Greenhouse Job Board API | Public | Company board token (from `boards.greenhouse.io/<token>`) |
| Lever Postings API | Public | Company site name (from `jobs.lever.co/<name>`) |
| Ashby Job Posting API | Public | Organisation name (from `jobs.ashbyhq.com/<name>`) |
| Remotive | Public, rate limited, attribution required | Nothing. Synced at most every 6 hours; links point to Remotive |
| Adzuna | Free API key | `app_id` and `app_key` from developer.adzuna.com. Supports India (`in`) |
| Jooble | API key on request | Key from jooble.org/api/about |
| Company career page | Public pages with schema.org `JobPosting` data | The page URL. `robots.txt` is respected |

## Assisted platforms

LinkedIn, Naukri, Indeed, Glassdoor, Foundit, Wellfound, Instahyre, Cutshort and Shine do
not offer individual job seekers an API for job search or application submission. Some have
partner programmes aimed at employers or applicant tracking systems, which need a business
agreement and approval.

For these, JobPilot provides:

1. a record of your profile link (never a password);
2. search links built from your preferences, opened in your own browser;
3. import: paste the job link and description to add it to your unified list, where it is
   deduplicated and scored;
4. assisted apply: tailored resume, cover letter and copy-ready fields, then you submit on
   the platform and tell JobPilot the outcome.

## Application submission

No source listed above lets a candidate submit applications through an API (Greenhouse and
Lever submission endpoints require the employer's own key). Two methods exist:

- **Assisted** (always available): you submit on the employer's page and confirm.
- **Email** (when a posting asks for applications by email and SMTP is configured): sent
  after your per-application approval, with the resume attached. With explicit standing
  consent enabled in Automation, matching email postings may be prepared, approved and sent
  automatically within the daily limit. It stays "sent, awaiting confirmation" until you
  confirm the employer received it.

A new authorised method is added by implementing the adapter in
`src/server/applications/adapters.ts`. Website applications remain assisted unless the
platform provides an official candidate-submission API and authorizes JobPilot to use it.
