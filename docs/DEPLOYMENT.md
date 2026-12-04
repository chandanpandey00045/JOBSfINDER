# Vercel deployment

JobPilot uses Vercel for the Next.js app and scheduled queue processing, Neon for PostgreSQL,
and S3-compatible object storage for persistent resume files.

## Configure Neon

1. Create a Neon project and database.
2. Set `DATABASE_URL` to Neon’s pooled connection string, using `sslmode=verify-full` for
   explicit certificate and hostname verification. The app preserves this verification for
   existing `sslmode=require` URLs too.
3. Set `DIRECT_URL` to Neon’s direct, unpooled connection string. Vercel builds use it to
   apply Prisma migrations; runtime queries use the pooled `DATABASE_URL`.
4. Configure Preview and Development with separate Neon branches/databases so test or
   preview deployments do not modify production data.

## Configure Vercel

Import the repository into Vercel and set these environment variables for Production and
the appropriate Preview environments:

- `AUTH_SECRET`: a random secret.
- `ENCRYPTION_KEY`: exactly 32 random bytes, base64 encoded. Keep a backup; losing it makes
  stored resumes and integration keys unreadable.
- `CRON_SECRET`: a random bearer token used to protect the scheduled endpoint.
- `APP_URL`: the public Vercel URL, including `https://`.
- `AUTH_TRUST_HOST=true`.
- `DATABASE_URL` and `DIRECT_URL` from Neon.
- `STORAGE_DRIVER=s3`, `S3_BUCKET`, `S3_REGION`, and the appropriate S3 endpoint and
  credentials. Vercel's filesystem is not persistent, so local file storage is not suitable.
- SMTP settings are required if you want email applications (including automatic email
  applications).
- Optional Gemini and Google OAuth settings as needed.

`vercel.json` configures a daily call to `/api/cron/tick`; Vercel supplies the
`Authorization: Bearer <CRON_SECRET>` header. This endpoint processes due queue work, so a
separate long-running worker is not needed on Vercel. Hobby cron schedules are limited to
once per day; a shorter interval requires a Vercel plan that supports more frequent cron
jobs. The configured daily run is scheduled for 02:30 UTC (08:00 India Standard Time).

Vercel builds run `prisma migrate deploy` before the Next.js build. Keep `DIRECT_URL`
available to the build so migrations use Neon’s unpooled connection.

For local production mode, run `npm run db:deploy` before `npm run build` and `npm start`.
Starting Next.js alone does not create database tables.

## Upload limits

Vercel Functions limit request payloads to 4.5 MB by default. JobPilot caps resume uploads
at 4 MB and sets the Server Action request limit to 4 MB to leave room for request overhead.

## Optional services

| Service | Setup |
|---|---|
| Google sign-in | Create an OAuth web client; redirect URI `<APP_URL>/api/auth/callback/google` |
| Gemini | Create a key in Google AI Studio and set `GEMINI_API_KEY` (see the README note on models and data use) |
| Email | Any SMTP provider. `SMTP_FROM` must be an address it lets you send from |
| Firebase / Google Cloud Storage | `STORAGE_DRIVER=s3`, `S3_ENDPOINT=https://storage.googleapis.com`, HMAC access key and secret |
| AWS S3, R2, MinIO | `STORAGE_DRIVER=s3` and the bucket's region or endpoint |

Test each one after configuring it: Gemini, Google sign-in, S3, Adzuna and Jooble have not
been exercised against the real services.

## Backups and secrets

- Back up the database, the stored files and `ENCRYPTION_KEY` together. Losing the key
  makes files and saved API keys unreadable. There is no key rotation tool yet.
- Changing `AUTH_SECRET` signs everyone out.
- Never commit `.env`.

## Checks after deployment

- `GET /api/health` returns `{"status":"ok"}`.
- Verify the Vercel Cron Job runs successfully and `/api/cron/tick` returns 401 without its
  bearer secret.
- In **Automation & Scheduler**, verify no "overdue" warning remains after a cron run.
- **Settings → System status** shows what is configured (administrators only).

To become an administrator, add your address to `ADMIN_EMAILS`, then prove you own it by
completing **Forgot password** once. In development without SMTP the link is printed in the
server console.
