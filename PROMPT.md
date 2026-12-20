# Build "Studex OS": the internal ERP for Studex Academic Consulting

You are building a production-ready internal business platform (a small ERP + CRM) for our company. Read this whole document **and every file in `/brand`** before writing any code. Work in the phases in section 8, and stop after each phase so we can test it.

---

## 1. Context: the business

- **Legal entity:** a Dutch company registered at the KvK, starting **11 January 2027**. It may be an _eenmanszaak_ or a _vof_ (two co-founders), so the legal form must be a setting, not hardcoded.
- **Trade names (handelsnamen) under the same KvK number:**
  1. **Studex Academic Consulting**: helps Spanish students choose Dutch (later other European) universities, apply, and handle the paperwork (Studielink, enrolment, housing, BSN, DUO, insurance…).
  2. **Faro**: AI-assisted website creation for small businesses (intake → AI draft → human review → launch).
     Each trade name has its own logo, colours, invoice numbering series and invoice template. They all share one company book, one VAT position and one KvK/BTW number.
- **Users: exactly two people, the two co-founders.** There are no other roles. Both have full access to everything. There is no public sign-up, no invitations UI and no role system. Just an allow-list of two email addresses in an env var.
- **Customers:** mostly private individuals (Spanish students and their parents; often the parent pays), plus small businesses for Faro.
- **Languages:** UI in **Spanish** by default, with **Catalan** and **English** (i18n from day one, using `next-intl`). Invoices and customer emails can be ES / CA / EN / NL per customer.
- **Formats:** EUR. Timezone Europe/Amsterdam. Spanish formatting everywhere: `2.694 €` (non-breaking space before €), dates written out ("15 de enero de 2027") or short ("15 ene 2027") in tables and timelines.
- **Wording rule:** visible text says "Países Bajos" / "Països Baixos", never "Holanda".

## 2. Tech stack (use exactly this; if you think something should change, ask first)

- **Next.js (latest stable, App Router) + TypeScript strict**, deployed on **Vercel**.
- **Database:** Postgres on **Neon** (Vercel Marketplace). ORM: **Drizzle**, with versioned migrations.
- **Auth:** **Auth.js (NextAuth v5)**: Google sign-in + email magic link, restricted to the two emails in `ALLOWED_EMAILS`.
- **Files:** **Vercel Blob**, private. Files are served only through authenticated routes, never public URLs.
- **UI:** Tailwind CSS + shadcn/ui primitives, **fully re-themed to the Studex design system (section 3)**. It must be **genuinely usable on a phone** (we log hours and photograph receipts on mobile) and installable as a PWA.
- **PDFs:** `@react-pdf/renderer` for invoices, quotes and reports.
- **Email:** **Resend**. **Scheduled jobs:** **Vercel Cron**.
- **Validation:** Zod on every server action/route. Forms: react-hook-form.
- **Receipt OCR (Phase 4):** Anthropic API (Claude, vision) extracts supplier, date, total, VAT rate and VAT amount from a receipt photo. The result is always shown for confirmation before saving.
- **Tests:** Vitest for business logic (invoice numbering, VAT maths, hour totals, tax-calendar date generation) and Playwright for the main flows.
- Provide `.env.example`, plus a `README.md` with local setup, Vercel deployment, migrations and seeding.

## 3. Design system: mandatory

The whole app (UI, emails, invoice/quote PDFs) uses the **Studex Consulting design system**. The source of truth is in `/brand/studex/`:

- `README.md`: voice, colour use, type, layout, lines, radii, shadows, motion, states, iconography, logo rules. **Follow it literally.**
- `tokens.json`: every colour, type style, spacing, radius and shadow token.
- `bundle.css`: the website's component CSS, for reference on exact values and behaviour.
- `components/*.md`: Button, Chip and DeadlineCard specs.
- `logos/`: logo rules. We will put `studex-logo-navy.svg`, `studex-logo-white.svg`, `studex-mark.svg` and the `arrow.svg` icon in there. If they are missing when you start, leave clearly named placeholders and tell us.

**How to apply it (the website is editorial; this is an app, so translate it, don't copy the website's layout):**

1. **Tokens first.** Generate CSS variables from `tokens.json` (`--navy`, `--navy-ink`, `--navy-900`, `--sky`, `--sky-ink`, `--sky-50`, `--paper`, `--paper-2`, `--white`, `--text`, `--muted`, `--line`, `--line-strong`, `--on-dark`, `--on-dark-muted`, `--line-dark`, `--placeholder`, `--status-ok`, `--status-error`, plus radii and shadows). Map them into the Tailwind theme and into shadcn's variables (`--background` = paper, `--card` = white, `--primary` = navy, `--ring` = sky-ink, `--border` = line, etc.). **No hardcoded hex values in components.** Add a script that fails the build if a raw hex colour appears outside the tokens file.
2. **Fonts:** Newsreader (serif, weight 400, slight negative tracking) and Hanken Grotesk (400/500/600) via `next/font/google`. Use **serif** for page titles, section titles, big KPI numbers (`stat`), invoice totals and empty-state headlines. Use **sans** for everything interactive: nav, tables, forms, buttons, labels, body. Numbers in tables, timers, counters and money columns use **tabular lining numerals**.
3. **Colour rules:** the ground is `paper`; cards, panels, dialogs and forms are `white` with a 1px `line` border and `radius-lg` (10px). The sidebar/nav is `navy-900` with `white`/`on-dark` text. The primary button is a `navy` fill (hover `navy-900`), and there is **one primary action per view**. Secondary actions use the ghost button. **`sky` is decorative only on light grounds** (dots, rules, timeline markers, progress bars). Any accent that must be read (eyebrows, links, numbers, icons) uses `sky-ink`. Use `muted` text only on `white`, or at 18.66px+ on `paper`.
4. **Status colours:** the design system has only `status-ok` and `status-error`. Derive a small, documented extension for warning/overdue/info that keeps WCAG AA contrast on white, and add it to the tokens file with a usage note. Status is never shown by colour alone: always add a text label.
5. **Lines, not boxes:** lists and tables are open rows separated by `line` hairlines. Don't use zebra stripes, heavy borders or card-per-row layouts.
6. **Flat:** no shadows except `shadow-focus` on focused fields, `shadow-card` on one floating element per screen at most (e.g. the "Next deadline" card on the dashboard, built from the DeadlineCard spec), and `shadow-float` on the mobile quick-add button.
7. **Radii:** buttons and inputs `radius` (6px), cards and panels `radius-lg` (10px), chips and filters `radius-pill`.
8. **Focus and states:** focus is a 2px `sky-ink` outline offset 3px; fields get a `sky-ink` border plus `shadow-focus`. Filter chips follow the Chip spec (`aria-pressed`, pressed = navy fill).
9. **Typography conventions:** sentence case for headings, buttons and nav. Eyebrows, table headers and category tags are UPPERCASE **via CSS `text-transform`**, using the `eyebrow` style. Buttons start with a verb ("Crear factura", "Registrar horas", "Subir ticket").
10. **Icons:** lucide icons restyled to 1.6px stroke, round caps, `currentColor`. The brand's **up-right arrow** goes after forward-action buttons and "ver todo" links. **No emoji anywhere.**
11. **Motion:** one easing, `cubic-bezier(.2,.7,.2,1)`, 200–500ms, small directional hovers. Everything stops under `prefers-reduced-motion`.
12. **Dark mode:** not in v1.
13. **Faro:** the app itself stays in the Studex design system. Only **Faro-branded documents** (Faro invoices, quotes and emails) use the Faro design system in `/brand/faro/` (its tokens, fonts and logo). Build the PDF/email templates as brand-themed, so each trade name pulls its own tokens.
14. Build a hidden `/design` page showing every token, type style and core component (button variants, inputs, chips, table, card, deadline card, empty state, toast), so we can check the system at a glance.

## 4. Users & security (two users only)

- Both users are owners with identical, full permissions. Every query still checks for an authenticated session server-side.
- Tasks, reminders and hours belong to a specific user, so "mine / the other person's / both" is a filter everywhere.
- **Audit log:** every create/update/delete on invoices, expenses, payments, customers and settings records who, when, and before/after.
- **Accountant access** is not a login. Provide **exports** (CSV/Excel + a ZIP of receipts and invoice PDFs per period) that we can send to an accountant.

## 5. Modules (functional spec)

### 5.1 Dashboard

- **Next deadline card** (DeadlineCard style) showing whichever comes first: a tax deadline or a student application deadline, with "Faltan N días".
- My tasks due/overdue, tasks I delegated that are still open, and reminders for today.
- **Money:** revenue this month/quarter/year, outstanding and overdue invoices, expenses this quarter, and **estimated VAT to pay for the current quarter, with its due date**.
- **Hours:** my hours this week, and year-to-date vs. target for each of us (5.7).
- **Pipeline:** leads by stage.
- Global filter by trade name: Studex / Faro / all.

### 5.2 CRM: contacts & customers

- **Contacts** (people) and **Organisations** (Faro B2B clients).
- **Student fields:** name, email, phone (WhatsApp), city/country, date of birth, nationality, school/level, language certificates (IELTS/TOEFL/Cambridge + score + date), target field, target start year, budget, source (Instagram, TikTok, referral, website…), GDPR consent date.
- A separate **payer** (e.g. a parent); invoices go to the payer.
- **Lead pipeline** (kanban): Nuevo → Primera llamada gratuita reservada → Llamada hecha → Propuesta enviada → Ganado / Perdido (with a reason). "Won" creates a customer + project.
- Activity timeline per contact (notes, emails, tasks, files, invoices), tags, search, filters, CSV import/export.

### 5.3 Projects (a customer engagement)

- Each project has a customer, trade name, service plan, status, dates, owner (one of us), and fixed or hourly pricing.
- **University applications** inside Studex projects: university, programme, country, intake, deadline(s), numerus fixus yes/no + selection date, portal (Studielink / university portal), status (Investigando → Preparando → Enviada → Oferta → Aceptada / Rechazada / Lista de espera), notes. Each application's deadlines feed the calendar (5.5).
- **Document checklist per student** (passport, diploma, transcript, motivation letter, CV, language certificate, references…) with uploads, status (falta / recibido / aprobado) and expiry dates.
- **Project templates:** a plan auto-generates its standard tasks and reminders with relative due dates.
- Tabs: Resumen, Tareas, Solicitudes, Documentos, Horas, Facturas, Notas.

### 5.4 Tasks & delegation

- A task has a title, rich-text description, optional project/customer link, assignee, creator, due date/time, priority, status (Por hacer / En curso / En espera / Hecha), labels, a checklist, comments and attachments.
- **Delegating** means assigning to the other co-founder. They get an in-app + email notification; the creator follows the task and is notified on completion or comments. Reassignment history is kept.
- Recurring tasks. Views: list, kanban, calendar, "Mis tareas", "Delegadas por mí".
- Quick-add: keyboard `N` on desktop, floating button on mobile.

### 5.5 Calendar & reminders (including the Belastingdienst tax calendar)

One **calendar** merges five layers, each with its own toggle and a colour/marker from the tokens:

1. **Tasks** (due dates).
2. **Reminders** (manual, on anything or standalone, for me / the other person / both).
3. **Student deadlines** (from applications and document expiries).
4. **Finance:** invoice due dates, recurring invoices, expected payments.
5. **Tax & official deadlines (Belastingdienst / KvK)**, generated by rules (below).

**Tax calendar: rule-based, not hand-typed.** Build a `taxCalendar` module that generates events from the settings (filing frequency, legal form, KOR on/off, business start date) for the current and next year. Rules for v1:

- **VAT return + payment (btw-aangifte), quarterly by default:** due by the last day of the month after each quarter, i.e. **Q1 → 30 April, Q2 → 31 July, Q3 → 31 October, Q4 → 31 January of the next year**. Both the return and the payment must arrive by that date. A return is needed even with no turnover. Support the monthly option (end of the following month) and the yearly option (31 March of the next year) as settings. Our first period is Q1 2027 (we start 11 January 2027), due 30 April 2027.
- **Income tax return (aangifte inkomstenbelasting):** opens 1 March, normally due **1 May** of the following year (the exact date is in the Belastingdienst letter, so make it editable per year). Add a reminder that an **extension (uitstel) must be requested before that date**, normally to 1 September. If we are a vof, each partner files their own return, so create one event per partner.
- **Weekends/holidays:** if a deadline falls on a weekend or Dutch public holiday, show it on its real date but trigger the reminder by the previous working day.
- **Optional rules (toggle in settings, off by default):** EU intra-community services listing (ICP-opgaaf, same dates as the VAT return), KOR application/withdrawal timing, provisional assessment (voorlopige aanslag) instalments (we enter the amounts and dates from the letter).
- **Internal finance routines** (on by default, editable): monthly "reconcile bank and receipts" on day 5, a quarterly "prepare VAT report" task 10 days before each VAT deadline, and a 31 December "year-end close: check all receipts, unpaid invoices, hours total" task.
- Every generated event links to the screen that helps do it (e.g. the VAT deadline opens the quarterly VAT report from 5.6, prefilled).
- Each official event shows a small footnote: "Fecha según las normas de la Belastingdienst. Comprueba tu fecha exacta en Mijn Belastingdienst Zakelijk." The Belastingdienst does not send VAT reminders, so ours must be reliable.
- Store every rule's values (day offsets, dates) in a settings table, not in code, so we can update them if the rules change. Unit-test the generator for 2027 and 2028.

**Reminders:** in-app + email. Defaults for official deadlines: 21, 7 and 2 days before. Student deadlines: 30/14/7/1 days. Each reminder can be snoozed or marked done. Everything is sent to both of us unless assigned to one.

- **Daily digest email** at 08:00 Europe/Amsterdam to each of us (tasks, reminders, deadlines in the next 7 days). **Weekly email** on Monday with the finance overview and next tax deadline.
- **Views:** month, week, agenda list (the default on mobile), plus a "Plazos" view listing all upcoming deadlines grouped by layer.
- **iCal feed per user** (secret URL, regenerable) with layer selection, so it shows in Google/Apple Calendar.

### 5.6 Company book (bookkeeping light) & receipts

- **Expenses:** receipt upload (photo/PDF, multiple files), supplier, date, category (configurable: software, marketing/ads, travel, office, phone/internet, hosting/domains, education, representation, bank costs, other), trade name, amount incl. VAT, VAT rate (21% / 9% / 0% / exempt / EU reverse charge), VAT amount, who paid (company or which of us → reimbursement), payment method, optional project, notes.
- Receipts are **never deleted, only archived**. They are kept for the retention period (setting, default **7 years**).
- **Income** comes from paid invoices; manual income entries are also allowed.
- **Bank:** CSV import (ING, Rabobank, ABN AMRO, bunq, Revolut Business, plus a generic column mapper) with matching to invoices/expenses. No live bank API in v1.
- **Reports:** P&L per month/quarter/year and per trade name; expenses by category; a **quarterly VAT report** laid out like the Dutch btw-aangifte boxes (output VAT on sales, input VAT on expenses, balance to pay) with its due date from the tax calendar; and the accountant export.
- **Mileage log:** date, from/to, km, purpose, with the rate as a setting.

### 5.7 Time tracking

- Start/stop timer (persists across devices) plus manual entries: user, date, start/end or duration, optional project/customer and task, activity type (trabajo con cliente, ventas, marketing/contenido, administración, formación, desplazamiento), billable yes/no, rate, notes.
- Weekly timesheet grid. Reports per user/project/customer/activity/period, exported as CSV/PDF.
- **Hours-criterion tracker per person:** yearly target setting (default **1,225 h**, the Dutch _urencriterium_), a progress bar and the projected year-end total. Label it as an estimate to check with the accountant.
- "Facturar horas pendientes" turns unbilled billable hours into a draft invoice.

### 5.8 Quotes & invoices

- **Quotes** have a public accept link (token) and convert to an invoice on acceptance.
- **Invoices** can be created from scratch, from a quote, from hours, or from a plan in instalments (e.g. 50% at start, 50% on admission).
- **Mandatory Dutch invoice fields, validated before an invoice can be finalised:** legal name + trade name, address, KvK number, BTW-id, customer name and address, a unique **sequential number per trade-name series** (`STX-2027-0001`, `FARO-2027-0001`, generated in a DB transaction with no gaps), invoice date, service date/period, description, quantity, unit price, VAT rate and amount per rate, totals excl./incl. VAT, payment terms (default 14 days) and IBAN.
- **VAT handling is all settings:** rates of 21/9/0%; a **KOR toggle** (no VAT charged plus a configurable exemption line, a turnover threshold setting, and a dashboard warning as we approach it); per-line exempt and EU reverse charge options with the required note and customer VAT number. Settings show "Confirma el tratamiento del IVA con tu asesor."
- **Statuses:** Borrador → Emitida (locked, numbered, PDF stored) → Enviada → Pagada parcialmente → Pagada / Vencida → Abonada. **An issued invoice can never be edited or deleted**; corrections are made with a **credit note** (its own series, referencing the original).
- Send by email with the PDF attached and a payment link. Automatic overdue reminders at +3/+14/+30 days (editable templates per language).
- **Payments:** a provider interface with **Mollie** first (iDEAL, cards, SEPA; check whether Spanish payers can use Bizum through it). A webhook marks the invoice paid. Build the interface early and the integration in Phase 5.
- Recurring invoices (retainers, Faro hosting/maintenance). Bulk PDF download per period.
- **Templates per trade name in that brand's design system** (Studex: paper ground, navy-ink serif totals, hairline rules, sky-ink eyebrows, navy logo; Faro: from `/brand/faro`).

### 5.9 Services catalogue

- Services per trade name: name, description per language, price excl. VAT, VAT rate, unit (fixed / hour / month), active flag. Used in quotes, invoices and project templates.
- The Studex plans from our website (we will fill them in) plus add-ons. **The first call is free**: model it as a 0 € service so it appears in the pipeline.

### 5.10 Documents

- A file browser per customer/project with folders, image/PDF preview, versions and tags.
- Contract templates with merge fields → PDF → stored in the project. E-signing is out of scope, but leave a hook for it.

### 5.11 Settings

- **Company:** legal name, legal form, KvK, BTW-id, address, IBAN/BIC, contact details, start date.
- **Trade names:** name, logo, brand token set, invoice prefix and next number, sender email, default language, payment terms, footer.
- **Tax:** VAT rates, KOR + threshold, VAT filing frequency, tax-calendar rules and toggles (5.5), retention years, hours target, mileage rate.
- Email templates per language, and notification preferences per user.
- **Full data export** (JSON + CSV + all files as a ZIP). We must never be locked in.

## 6. Non-functional requirements

- **Security:** OWASP basics, server-side auth on every route/action, rate limits on auth and public links, private Blob, no secrets on the client, CSP headers.
- **GDPR/AVG** (student data is personal data): consent date, "export this person's data" and "anonymise this person" (keeping invoices for tax law), and a page listing sub-processors (Vercel, Neon, Resend, Anthropic, Mollie).
- **Money:** integer cents; one tested module for all VAT/total maths; round per line, then sum (documented).
- **Reliability:** Neon point-in-time restore documented, soft deletes, idempotent webhooks and cron jobs.
- **Performance:** server components by default, paginated tables, optimistic UI for tasks and the timer.
- **Accessibility:** WCAG AA. The contrast notes in `/brand/studex/README.md` are binding.
- **Code:** `/app`, `/components/ui` (themed primitives), `/components/brand` (DeadlineCard, Eyebrow, ArrowLink, StatNumber…), `/lib/{db,auth,invoices,vat,tax-calendar,time,email,pdf}`, `/db/schema`, `/db/migrations`. ESLint + Prettier, no `any`.
- **Seed script** with realistic fake data: both trade names, 10 students with applications, a Faro client, tasks delegated between the two users, hours, expenses, invoices in every status, and the generated 2027 tax calendar.

## 7. How to work

- Before Phase 1, ask us only the questions whose answers change the data model.
- Don't invent legal or tax values beyond the defaults stated here. Anything legal is a configurable setting.
- After each phase: what was built, what to test manually, known limitations, the next step. Commit with clear messages.
- If two requirements conflict or one is unclear, ask instead of guessing.

## 8. Build phases (stop and report after each)

1. **Foundation + design system:** stack, tokens → CSS variables/Tailwind/shadcn theme, fonts, the `/design` page, the hex-colour lint, full DB schema (show us an ER overview before migrating), auth with the two-email allow-list, layout (navy-900 sidebar, mobile bottom nav), i18n, settings (company + trade names), deploy to a Vercel preview.
2. **CRM + projects + tasks + calendar:** contacts, pipeline, projects with templates, applications, document checklists, tasks with delegation and notifications, reminders, the five-layer calendar, the **tax-calendar generator with tests**, iCal feeds, the daily/weekly digest crons.
3. **Time tracking:** timer, timesheet, reports, hours-criterion tracker.
4. **Company book:** expenses with receipt upload + Claude OCR, bank CSV import/matching, mileage, P&L, quarterly VAT report linked to the VAT deadlines, accountant export.
5. **Quotes & invoices:** catalogue, quotes with an accept link, invoices with legal validation and numbering, credit notes, brand-themed PDFs, email sending, overdue reminders, recurring invoices, Mollie.
6. **Polish:** dashboard with the next-deadline card, PWA, GDPR tools, full export, Playwright tests, README.
