# JobPilot architecture

## Repository analysis

The project uses managed Neon PostgreSQL for application data. The app does not require a
local database server. Redis is not required.

## Stack decisions

| Area | Choice | Reason |
|---|---|---|
| Web | Next.js 16 App Router, TypeScript 5.9 | Requested. TS 5.9 rather than 7 for tool compatibility. |
| UI | Tailwind CSS 4, small shadcn-style components in `src/components/ui` | No generator dependency, full control. |
| Data | Prisma 7 (stable line) + Neon PostgreSQL | Neon provides managed PostgreSQL; Prisma 7.x is pinned because `prisma@latest` is a release candidate. |
| Auth | Auth.js v5, credentials + Google | JWT sessions with a database-checked session version for revocation. |
| Queue | Database table + Vercel Cron endpoint | No Redis or long-running production worker required; a worker remains available for local development. |
| Files | Encrypted local disk for development, or an S3-compatible bucket in production | Vercel filesystems are ephemeral; durable storage uses S3-compatible storage, including Firebase/GCS via HMAC keys. |
| AI | Google Gemini (default `gemini-3.1-pro-preview`) when `GEMINI_API_KEY` is set; deterministic local engine otherwise | Chosen by the project owner in place of OpenAI. All provider code is in `src/server/ai/client.ts`. The app is usable without a key and always says which engine produced output. |

## Layout

```
prisma/              schema and migrations
src/app/             routes: (auth), (app), api
src/components/      UI primitives and feature components
src/server/          server-only domain logic
  auth/              accounts, passwords, sessions
  connectors/        one adapter per job source
  jobs/              normalisation, dedupe, ingestion, search
  matching/          scoring engine
  resumes/           extraction, parsing, tailoring, export
  applications/      prepare, approve, submit, confirm
  automation/        scheduler and task handlers
  ai/                Gemini wrapper
src/worker/          background worker entry point
tests/               unit and database integration tests
```

Rule: pages and server actions are thin. They authenticate, validate with Zod, and call
`src/server`. Every query on user data is scoped by `userId`.

## Data flow

```
connectors --> normalise --> dedupe --> Job / JobSource / JobSkill
                                          |
profile + resume + preferences --> matching --> JobMatch (per user)
                                          |
                       prepare --> review --> approve --> submit --> confirm
                                                                    |
                                              ApplicationHistory --> analytics
```

## Job visibility and duplicates

Resume-based search is enabled by default. Source queries and matching use the selected
resume's original version (or the default resume), not starter profile skills or titles.
Location preferences are unrestricted in this mode. Manual preferences remain available
when resume search is disabled. Opening Find Jobs triggers an authenticated discovery-only
action; it never invokes application preparation or submission. When no automatic source
has been configured, this action connects Remotive's public API, without overriding a
previous disconnect.

A user sees a job only when a `JobMatch` row links it to them. Jobs from public APIs are
shared (`ownerKey = "public"`); manually imported jobs are private (`ownerKey = userId`).

A posting is treated as an existing job when, in order:

1. the same platform and source ID already exists;
2. the canonical URL (tracking parameters removed) already exists;
3. normalised company + title + location match **and** the posting comes from a different
   platform, or the description is nearly identical. Two distinct openings with the same
   title on one board stay separate.

## Application state

`status` is the pipeline stage the user sees. `submissionState` is the delivery mechanics.

```
SHORTLISTED --prepare--> READY_TO_APPLY (NOT_STARTED)
  --user approval or email auto-apply opt-in (stores content hash)--> approved
      assisted: AWAITING_USER --user confirms--> APPLIED / CONFIRMED
                              --user reports error--> APPLICATION_FAILED
      email:    QUEUED -> SENDING -> SENT_UNCONFIRMED --user confirms receipt--> APPLIED
                              \-> FAILED (rejected by server) or UNKNOWN (outcome unclear)
```

Invariants, enforced in `src/server/applications`:

- An application is approved only by a per-application user action or the user's explicit
  standing email auto-apply opt-in; automation may send only eligible email applications.
- Automatic applications are restricted to jobs above the user's match threshold that list
  an application email, and still respect the daily application limit.
- Turning off standing consent prevents queued auto-approved applications from being sent.
- Editing resume, cover letter or answers after approval cancels the approval.
- `APPLIED` requires confirmation. A mail server accepting a message is not confirmation.
- A send with an unknown outcome is never retried automatically.
- One application per user per job (unique constraint and idempotency key).

## Security

- Passwords: scrypt with a per-user salt. Reset tokens: random, hashed, single use, 1 hour.
- Integration API keys and stored files: AES-256-GCM with `ENCRYPTION_KEY`.
- Google OAuth tokens are not stored; only the account link is.
- Server actions rely on Next's origin check; other mutating routes check origin or a secret.
- Database-backed rate limits on auth, sync, import, upload and AI actions.
- Outbound fetches of user-supplied URLs are restricted to public HTTPS addresses.
- Job descriptions are converted to plain text before storage.
- Audit log for security-relevant and application events.
