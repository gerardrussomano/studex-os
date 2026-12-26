# Studex OS

Internal operating system for Studex (and its second trade name, Faro): CRM, projects, tasks, calendar, time, books, invoices and documents, for a two-person eenmanszaak in the Netherlands.

All six phases of the plan are built. See `PROMPT.md` for the full plan, `docs/DECISIONS.md` for the assumptions made, and `docs/ER.md` for the data model.

## Stack

Next.js 16 (App Router, `proxy.ts`) · TypeScript strict · Tailwind v4 (generated from `brand/*/tokens.json`) · Drizzle ORM + Postgres (Neon in production) · Auth.js v5 (Google + Resend magic link, two-email allow-list) · next-intl (es / ca / en) · Zod · Vitest · Playwright.

## Local setup

Requirements: Node 22+, pnpm 10+, Postgres 16.

```bash
pnpm install
cp .env.example .env          # then fill in the values below
createdb studex_dev            # and studex_test for the DB tests
pnpm db:migrate               # applies db/migrations
pnpm db:seed                  # idempotent: users, company, trade names, settings, tax rules
pnpm dev                      # http://localhost:3000
```

Minimum `.env` for local work:

| Variable                               | Notes                                                                                                                                                                                      |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                         | `postgres://user:pass@localhost:5432/studex_dev`                                                                                                                                           |
| `AUTH_SECRET`                          | at least 32 characters (`openssl rand -base64 32`)                                                                                                                                         |
| `ALLOWED_EMAILS`                       | comma-separated, **maximum two**. Nobody else can sign in.                                                                                                                                 |
| `RESEND_API_KEY`, `EMAIL_FROM`         | optional. Locally, without a key, emails (including magic links) are printed to the server console. On Vercel, without a key the magic-link sign-in is switched off and nothing is logged. |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | optional; Google sign-in button works once set                                                                                                                                             |
| `E2E_AUTH_SECRET`                      | **local/CI only**, at least 32 characters. Enables a test-only sign-in used by Playwright. The app refuses to boot if it is set on any Vercel deployment.                                  |

Every variable is documented in `.env.example`.

## Design tokens

`brand/studex/tokens.json` and `brand/faro/tokens.json` are the single source of truth. `pnpm tokens` (run automatically before `dev` and `build`) generates:

- `styles/tokens.css`: CSS variables, the shadcn variable mapping, the Tailwind `@theme` and `type-*` utilities;
- `lib/brand/tokens.generated.ts`: resolved themes for emails and PDFs;
- `public/brand/<brand>/`: logos copied from `brand/*/logos` (placeholders are used while the files are missing).

**No hex/rgb/hsl literals are allowed outside the generated files.** `pnpm lint:hex` checks this and runs before every build, so a hardcoded colour fails the build. The living style guide is at `/design`.

## Database

- Schema: `db/schema/*.ts`. Overview: `docs/ER.md`.
- Create a migration after a schema change: `pnpm db:generate`, review the SQL, then `pnpm db:migrate`.
- `db/migrations/0001_invoice_lock.sql` is hand-written: triggers that make issued invoices and their lines immutable, and block deletes on expenses, expense files and the audit log.
- Money is stored as integer cents; times as `timestamptz` and shown in Europe/Amsterdam.

## Tests

```bash
pnpm test                 # unit + database tests (needs a local studex_test database)
pnpm build && pnpm test:e2e            # browser tests, desktop and mobile side by side
pnpm test:e2e phase2                   # only the files that match
pnpm test:pool            # the database tests with one connection, as on Vercel
```

`pnpm test:e2e` clones a seeded template into `studex_e2e_*` databases and starts one server per
part, so the tests run in parallel and never touch your development data. It needs a local
`DATABASE_URL` whose user may create databases, plus `E2E_AUTH_SECRET`.

`pnpm db:seed:demo` fills an empty local database with a realistic, fictional administration: ten
students with applications, a Faro client, delegated tasks, hours, expenses, invoices and quotes in
every status, folders, tags and a contract. The tax calendar for this year and the next comes with
the foundation seed. It refuses to run on Vercel or against a hosted database.

## Deploying to Vercel + Neon

1. Import the repository in Vercel (framework: Next.js; install command `pnpm install`).
2. Add **Neon** from the Vercel Marketplace; it sets `DATABASE_URL` for each environment. Use the pooled connection string.
   **Previews need a database of their own**, connected to Preview only with the prefix `PREVIEW` (`PREVIEW_DATABASE_URL`), because a build runs the migrations. Without it a preview doesn't build. It gets made-up data and never sends an email.
3. Set the environment variables from `.env.example` (Production and Preview). Use a different `AUTH_SECRET` per environment. **Do not set `E2E_AUTH_SECRET` on Vercel** (the app refuses to start).
4. Deploy. Vercel runs `pnpm vercel-build`, which applies the migrations, seeds the foundation rows (idempotent: trade names, numbering, settings, tax rules, categories; on a deployment no fictional users or company data) and builds. The two accounts are created at first sign-in. Edit the seeded company data in Settings afterwards.
5. Sign-in: the login page shows only the methods that are configured. **Google** needs `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`, with `https://<domain>/api/auth/callback/google` as an authorised redirect URI. **Magic link** needs `RESEND_API_KEY` (verify the sending domain and set `EMAIL_FROM`).
6. **Files** need a private Vercel Blob store (`BLOB_READ_WRITE_TOKEN`); without it uploads say so and the rest works. **Receipt reading** needs `ANTHROPIC_API_KEY` and **online payment** `MOLLIE_API_KEY`; without them those buttons stay hidden.
7. Cron jobs live under `/api/cron/*`, are declared in `vercel.json`, and require `Authorization: Bearer $CRON_SECRET`.

### Google Calendar and Meet

Calls booked on the Send page go to one shared "Studex" calendar with a Google Meet link. Once, in the Google Cloud project of `AUTH_GOOGLE_ID`:

1. Enable the **Google Calendar API**.
2. Google Auth Platform → **Clients** → the web client: add `https://<domain>/api/google/callback` as an authorised redirect URI.
3. **Data access**: add the scope `https://www.googleapis.com/auth/calendar.app.created`. The app only sees the calendar it makes itself.
4. **Audience**: publish the app ("In production"). While it is in "Testing", Google ends the access after 7 days.
5. In the app, Settings → **Google Calendar** → Connect, with a Google account both founders can sign in to: only that account can let a customer into the call. The page explains how to share the calendar with the other founder.

### Contracts (Studex)

A quote of a trade name with `contract_signing` (only Studex) to a private person is one PDF with the general conditions, signed online. Before the first one can go out:

1. Settings → **Company**: registered name, legal form, address, KvK, email, phone and btw-id. A founder can tick that the btw-id is still pending.
2. Settings → **General conditions**: check the Spanish draft against the original and put it into force. Other languages need their own text; without one, that language can't be sent.
3. On studexconsulting.eu, link to `https://<domain>/desistir` (`?lang=es|ca|en|nl`). The law asks for a withdrawal function that is easy to find, and customers must be told where it is.

The signed PDF, the signatures and the scans are private files. The rules and their reasons are in `docs/DECISIONS.md` (118 and on).

### Your data

- **Full export:** Settings → Data and privacy downloads one ZIP with every table (JSON and CSV) and every stored version of every file.
- **One person:** the contact page downloads everything held about them, or anonymises them. Issued invoices stay, because tax law requires it.
- **Sub-processors:** `/legal/subprocessors` is public and lists who processes data for the company.
- **On the phone:** "Add to home screen" installs the app. The device stores only a "no connection" page, never customer data.

### AI assistants

Claude, Muse or another assistant can work in the app as a member with its own access (Settings → Assistants). It connects to `https://<domain>/api/mcp` (Model Context Protocol, streamable HTTP).

- **With a sign-in screen:** add that address as a custom connector in the assistant's app, sign in here and press "Allow".
- **With a key:** Settings → Assistants → create a key, and send it as `Authorization: Bearer <key>`.
- The tools are in `lib/assistants/tools.ts`, the sign-in in `lib/assistants/service.ts`. `APP_URL` must be the public address, because the assistant's app checks it.
- **The office on the home page** (`lib/office`, `components/office`) shows who is working on what, and what they get up to in between (`breaks.ts`). Click Claude to ask for something. It works in the founder's own Claude account: Settings → Assistants → "Claude in the office" explains how to create the scheduled task there and connect it. No API key is needed. Muse opens in its own app.

### Backups and restore (Neon)

Neon keeps a point-in-time restore window (7 days on the free plan, longer on paid plans). To restore:

1. Neon console → project → **Branches** → **Restore** (or create a branch from a timestamp to inspect first).
2. Choose the timestamp just before the incident; restore to a new branch if you want to compare.
3. Point `DATABASE_URL` in Vercel at the restored branch (or restore in place) and redeploy.

Invoices, expenses and the audit log cannot be deleted at the database level, so restores should rarely be needed for those.

## Project structure

```
app/                 routes (app/(app) is the signed-in shell, app/login is public)
components/ui        primitives (button, field, input, card, table, chip, status, dialog, tabs…)
components/brand     brand components (arrow, eyebrow, stat number, deadline card, empty state, logo)
components/layout    sidebar, mobile nav, quick add, brand filter
lib/{db,auth,invoices,vat,tax-calendar,time,email,pdf,…}
db/schema, db/migrations, db/seed
messages/{es,ca,en}.json
brand/               source brand files (tokens, README, logos)
docs/                decisions and ER overview
```
