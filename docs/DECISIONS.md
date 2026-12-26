# Decisions and assumptions

PROMPT.md asks for questions whose answers change the data model. Phase 1 ran without a round-trip, so these are the assumptions taken, each designed to be cheap to change. **Please confirm or correct them before Phase 2.**

## Data model

1. **Legal form is a setting, not a constant.** `company.legal_form` is `eenmanszaak` (default) or `vof`. Phase 1 assumes the two founders run one eenmanszaak; if it is a VOF, profit split and per-partner tax screens change in Phase 4 but the tables don't. `users.is_partner` marks who counts as an owner.
2. **One company, two trade names.** `company` is a single row (id = 1, enforced by a check). Studex and Faro are rows in `trade_names`, each with its own brand key, document language, sender address, payment terms, footer, email templates and number series. The IBAN and KvK are shared (company level).
3. **Customer = contact OR organisation** (exactly one, enforced by check constraints on quotes, invoices and projects). The **payer** (parent, sponsor, company) is a separate contact/organisation referenced from the student, so invoices can go to the payer while the project stays with the student.
4. **Numbering:** one gapless series per trade name × document kind (invoice, credit note, quote) × year, e.g. `STX-2027-0001`, `STX-CN-2027-0001`, `FARO-2027-0001`. Numbers are taken inside the transaction that issues the document (row lock via upsert), so a rollback never leaves a gap. The next number can be edited in Settings **only until the first document of that year is issued**.
5. **Credit notes, not edits.** Issued invoices are immutable at database level (triggers); corrections are credit notes referencing the original.
6. **EUR only.** All money is integer cents; no currency column.
7. **Tax values are data, not code.** Tax rules (deadlines, reminders) live in `tax_rules` with yearly overrides; thresholds and rates that PROMPT.md says not to invent (the KOR threshold, the mileage rate per km) are seeded as **empty** settings and shown as "Por rellenar" in Settings → Fiscal until you fill them in.
8. **Expenses, expense files and the audit log can't be deleted** (triggers), to keep the 7-year retention trail. User-facing records use soft deletes (`deleted_at`).
9. **Students are contacts** with student fields (programme, intake, language certificates) rather than a separate table, so a student who becomes a paying client keeps one record.

## Application

10. **Two-email allow-list** is enforced in three places: the Auth.js `signIn` callback, `getCurrentUser()` on every server render/action (a session for a removed email stops working), and `ALLOWED_EMAILS` validation (max two) at boot.
11. **JWT sessions** (not database sessions) so the proxy can check auth without a DB round-trip; the user row is still re-read per request.
12. **Test sign-in:** a Credentials provider gated by `E2E_AUTH_SECRET` lets Playwright sign in. It only accepts allow-listed emails, needs a secret of at least 32 characters compared in constant time, and the app refuses to start if the variable is set on any Vercel deployment (previews included).
13. **No locale in URLs.** The interface language (es/ca/en) is a per-user preference stored on the user, so it follows them to every device (a cookie covers the signed-out login page); documents have their own language per trade name/customer (es/en/nl).
14. **`cacheComponents` is off** for now: every page is per-user and dynamic. Looked at again in Phase 6: still so, because nothing here can be shared between visitors.
15. **shadcn-style primitives were written by hand** in `components/ui` from the brand component specs (the shadcn registry isn't reachable from the build environment). They use the same CSS variable names, so the shadcn CLI can be added later.
16. **Native `<select>`** is used for selects (accessible on mobile, no custom popover) until a module needs search-as-you-type.
17. **Single-key shortcut.** `N` opens quick add; each user can switch single-key shortcuts off in Perfil (WCAG 2.1.4).
18. **Status extension tokens.** The brand palette has no warning/overdue/info colours or tinted backgrounds, which the calendar layers and invoice states need. They were added to `brand/studex/tokens.json` marked `"extension": true`, all meeting AA on white. Status is never shown by colour alone (always text + icon).

## Phase 2: CRM, projects, tasks, calendar

19. **One cron endpoint** (`/api/cron/daily`, Bearer `CRON_SECRET`) is scheduled every hour from 06:00 to 18:00 UTC, because Vercel Cron has no time zones and may be up to an hour late. The first run of the day updates the calendar, every run sends the reminders due within the hour, and the first at or after the hour set in Ajustes sends the digests. Each step is recorded in `cron_runs`, so a retry never sends twice.
20. **Generated reminders** (tax, student deadlines, expiring documents) carry a source key, so recalculating moves them instead of duplicating them. They fire at 08:00 Amsterdam and count from the working day before when a deadline falls on a weekend or holiday. Nothing is created for dates already past.
21. **Official tax lead times are shared:** changing the days for one official rule changes them all. Entering a provisional assessment turns that rule on.
22. **All-day tasks** are stored at 12:00 Amsterdam, so a change of summer time never moves them to another day.
23. **The iCal address is shown once;** only its hash is stored. Creating a new one stops the old one.
24. **CSV import** skips rows whose email already exists, takes up to 1,000 rows, and saves all of them or none. The payer column is exported for reading only.
25. **Winning a lead creates one project** unless there is an active or paused one. Losing needs a reason. A business contact with an organisation is won for the organisation.
26. **Calendar layers** differ by shape as well as colour. The task board shows finished tasks for 14 days.
27. **A project gets its template's tasks once,** when the template (or the service it belongs to) is chosen. Editing the template later changes new projects only.
28. **Deadlines don't disappear when their date passes:** open official and student deadlines stay under "Plazos vencidos", on the dashboard and in the daily email until ticked. Reminders are cancelled as soon as their deadline is done or gone, and come back if it is reopened.
29. **VAT returns with the KOR active** stay in the calendar by default; a switch in the rule turns them off. Confirm with the accountant.

## Phase 3: time tracking

30. **One running timer per person, kept on the server,** so every device shows it. Starting another saves the running one first. A timer that has run for over 24 hours must have its start corrected or be discarded. An entry belongs to the day it started.
31. **Billable follows the project:** hours are billable by default only on projects charged by the hour, since a fixed price already includes the work. Each entry can say otherwise. The rate is copied into the entry, so changing the project's rate later changes nothing already logged.
32. **An entry with a project takes its customer from the project.** Hours on an invoice can't be changed or deleted.
33. **Timesheet cells** can be typed over when they hold one plain entry. Several entries, or one with start and end times, are edited in the list.
34. **The hours projection** is the average pace since 1 January (or the company's start date, if later) and is shown after 14 days. It is labelled as an estimate to check with the accountant.
35. **Company book, two views of the same money.** Results (P&L) count income on the day it is received and costs by the date of the receipt, excluding VAT. The VAT return counts sales by invoice date, paid or not, and purchases by receipt date. Confirm with the accountant which system the company uses.
36. **Partial payments** are split into net and VAT in proportion to the invoice, with a running total so the parts always add up to the invoice.
37. **Under the KOR** costs count including VAT and no input VAT is deducted.
38. **Costs without a trade name are shared** and get their own column in the results instead of being divided between Studex and Faro.
39. **VAT boxes the app fills:** 1a, 1b, 1e, 3b and 4b, plus 5a and 5b. The rest show a dash and are filled in by hand. Purchases with EU reverse charge appear in 4b at the standard rate and are deducted in 5b. Exempt sales go in no box and are reported separately with a warning about partial deduction.
40. **Expenses are never deleted, only archived.** Registered receipts are kept for the retention period (7 years after the end of the year). A receipt that was uploaded and never registered can be removed. A likely duplicate is a warning, not an error.
41. **Mileage** keeps the rate of the day it was logged. No rate is preset: the app asks for it. It is a cost in the results, separate from reimbursements.
42. **Receipt reading** only fills empty fields, is always confirmed by a person and is limited to 40 readings an hour per person. Without `ANTHROPIC_API_KEY` the button doesn't appear.
43. **Bank import** recognises ING, Rabobank, ABN AMRO, bunq and Revolut Business CSVs and maps any other by column name. Transactions are deduplicated, so overlapping files are safe. A link is automatic only when amount and name (or invoice number) agree and no other candidate is within 14 days. "Set aside" is for transfers, tax payments and private money.
44. **Accountant export:** one ZIP per period with CSVs, receipts and invoice PDFs, named so each row in the expenses CSV points to its files.
45. **KOR has dates** (from / until), so switching it on never rewrites earlier periods. Each expense and invoice follows the rules of its own date. A period partly under the KOR still gets a VAT return in the calendar. Under the KOR, EU reverse-charge VAT is a cost because it can't be deducted.
46. **Open amount of an invoice** = total + its credit notes - payments. A credit note is only a debt to the customer for the part that was already paid.
47. **Other income is entered as received, VAT included**, so it always equals the bank amount.
48. **An import can be undone** while none of its transactions is linked. Supplier matching ignores legal forms and countries ("Google Ireland Limited" matches on "Google").
49. **Manual EU income** without a customer VAT number appears in the ICP list as "VAT number missing" instead of being left out.

## Phase 5: quotes and invoices

50. **An invoice follows the KOR rules of its issue date.** Under the KOR every line is exempt and the document carries the exemption line from Settings. Confirm with the accountant how lines that are exempt for another reason should be worded.
51. **Nothing is issued while something is missing.** The page lists what the law asks for (company details, customer address, date of the service, a customer VAT number for a reverse charge, the legal line in the document's language) and links to where to fill it in.
52. **Quotes get their number when they are sent,** not when they are drafted. If the email fails, the number stays with that quote and sending again uses it.
53. **A credit note keeps the customer and VAT rates of its invoice** and can't credit more than what is left of it. When an invoice is credited in full, its hours, instalment and quote can be invoiced again.
54. **Instalments by percentage** are worked out on the running total of the project price excluding VAT, so the parts always add up to the price.
55. **Reminders for late invoices:** only the latest stage reached goes out, once, and only for invoices that were really sent. They can be paused per invoice.
56. **Recurring invoices** keep their day of the month (31 January, 28 February, 31 March). Each prepares a draft, issues or issues and sends, as chosen. If something is missing, a draft stays behind with a notification.
57. **Public links** (`/q/…`, `/pay/…`) are signed with `AUTH_SECRET`. Changing that secret stops every link already sent. Accepting a quote stores the name, the time and the IP address.
58. **Mollie** tells us only that "something changed"; the app then reads the payment back with its own key and records the difference, so repeated or out-of-order messages do no harm and refunds are recorded too. The code was written against Mollie's official client types and tested with a stand-in, not with the live service. Without `MOLLIE_API_KEY` the pay page shows only the bank details.
59. **Bizum** is a method in Mollie's API, marked beta. Mollie's help centre asks for a Spanish business bank account, so ask Mollie whether a Dutch company qualifies before promising it.
60. **PDFs are stored when issued.** Without file storage (`BLOB_READ_WRITE_TOKEN` on Vercel) they are made each time from the frozen data, and stored by the hourly run once storage exists.
61. **One database connection per server on Vercel.** Code inside a transaction must never use another connection. `pnpm test:pool` runs the database tests with one connection to catch it.

62. **A sent quote keeps the customer and company data of that day.** Sending a changed copy to the same customer withdraws the earlier version. Drafts that already have a number are withdrawn, not deleted. A quote of €0 can be accepted and makes no invoice.
63. **The last credit note of an invoice takes exactly the VAT that is left**, so rounding never leaves a cent open.
64. **Hours without a rate can't be invoiced.** They are shown as such, so the rate is filled in first.
65. **An automatic invoice that is interrupted** is picked up by the next hourly run. Saving an ended or paused agreement doesn't start it again.

## Phase 6: dashboard, documents, privacy

66. **Dashboard money** uses the same figures as the company book: income is what was received, excluding VAT; expenses are by receipt date and include mileage. With a trade name chosen, shared expenses are left out. The estimated VAT is always for the whole company and follows the filing frequency in Settings.
67. **The KOR warning** appears only while the KOR is on and a threshold is filled in. No threshold is preset.
68. **Documents are organised by customer or project.** Quotes, invoices and student documents show up there too, but only uploaded files and contracts can be renamed or moved. Folders can be deleted once empty.
69. **Contracts:** the app ships no contract text. A template is plain text with fields; the filled-in text is shown and can be changed before the PDF is made. A field that is still open stops it.
70. **E-signing hook:** `lib/contracts/signing.ts` defines what a provider must do, and `generated_documents` has the columns for it. No provider is connected.
71. **Anonymising** keeps issued invoices, numbered quotes, payments, their PDFs, the contracts of invoiced projects, and hours without the name. It is refused while there are active projects, open invoices, drafts or recurring invoices. It also blanks the old values in the audit log, through a database switch only that action uses.
72. **Deleting a contact** hides it; the data stays until it is anonymised. Settings lists the people this applies to.
73. **The full export** leaves out sign-in data, link tokens and storage paths.
74. **Sub-processors:** the page lists the five providers of the plan. Google is listed only while the shared calendar is connected (see 104). If a founder subscribes to the calendar feed from Google or Apple, the names in it reach that company too.
75. **Installable app:** the service worker stores only the "no connection" page, so no customer data stays on a phone. There is no offline editing.
76. **An anonymised contact is closed.** No new files, notes or stage changes: they would hold personal data that can't be erased again from the app.
77. **Contracts only print characters the brand's fonts have.** Others are named when saving, instead of coming out as a different sign.
78. **Only our own screens are installable.** Customers' links and the sub-processors page have no manifest or service worker.

## Assistants (after phase 6)

79. **An assistant is a member that can't sign in to the website.** Claude, Muse or another one gets its own row in `users`, with an address that can't exist (`…@assistant.invalid`). What it adds and the audit log carry its name. It never counts as a co-founder: it can't be given tasks, hours or expenses, and gets no messages.
80. **Two ways in:** the assistant's app opens our own approval page (OAuth 2.1 with PKCE, `/connect`), or a founder creates a key for apps that only accept one. Only hashes are stored. Access lasts an hour and renews itself for up to 90 days without use; a key lasts a year. A one-time code that comes back, or a renewal token that comes back more than a minute later, ends that connection (within the minute it counts as a lost answer). If the founder who approved it loses access, so does the assistant.
81. **What assistants can't do:** delete, send, issue, record payments, or reach the bank, files, exports and settings. There is no tool for it, so no instruction hidden in a record can make it happen. Quotes and invoices stay drafts until a founder issues them.
82. **Private data goes in, not out.** An assistant sees names, study plans, projects, tasks and the calendar. Email, phone, address, date of birth, nationality and notes are never returned, and it can fill them in only while they are empty. Free text a founder typed in a title can still hold personal data.
83. **Consent (GDPR) can't be recorded by an assistant.** A founder does that on the contact's page.
84. **Sub-processors:** Anthropic (Claude) and Meta (Muse) appear on the public page only while such an assistant has access. Whether the privacy policy covers sharing student data with them is for the adviser; the settings page says so.
85. **Client registration is open, as the protocol needs.** Registering gives no access. The approval page shows where the access goes and warns when it doesn't know the address.

86. **Invoices prepared by an assistant** are made out to the customer's payer when there is one, as everywhere in the app. Amounts take at most two decimals; more is refused instead of rounded.

## Retention (after phase 6)

87. **Enquiries are erased 12 months after the last contact**, as the privacy policy promises (GDPR art. 5(1)(e); Dutch law, the AVG and UAVG, sets no fixed term for them). Last contact is the latest logged note, email, call or meeting, change of stage or quote sent, or else the day the person was added. An enquiry is anyone with a lead stage, any student or parent, and any deleted contact, who never became a customer.
88. **Customers are never erased by the job:** anyone won, with a project or application (deleted ones too), an issued invoice or an accepted quote, and the contact people of such an organisation. Invoices and the books keep the 7 years of Dutch tax law (AWR art. 52).
89. **Nobody is erased without 14 days' notice** to the founders (in the app and by email, without names) and a place on the list in Settings > Data. New contact restarts the 12 months. An open quote, a draft or a recurring invoice puts it on hold, and the list says so.
90. **Families count together:** contact with a parent who pays keeps the student's enquiry alive and the other way round, and the parent goes once no child is left. A parent of a customer stays, and so does every student whose payer is a customer, because the project may be in the parent's name only. A brother or sister who only enquired is then erased by hand.

## Virtual office (after phase 6)

91. **Requests from the office run in the founder's own Claude account**, on the plan they already pay for, not on pay-per-use through the API or Neon (founder's choice, 24 December 2026). Anthropic doesn't let an app sign in to Claude with a personal plan, but it does let it start a scheduled task there. The ERP only starts that task and sends nothing along; Claude collects the request and leaves its answer through the Studex connector, with the same tools, limits and log as every assistant (79-86). Cost: it takes a moment to start, it counts towards the plan's usage, and Anthropic calls that way in experimental.
92. **Each founder connects their own account,** because a personal plan isn't for sharing. The token can only start that one task and is stored encrypted with a key derived from `AUTH_SECRET`; whoever got hold of it could start Claude, which would find nothing waiting. A request is handed over once, one at a time and 50 a day per founder. Not collected within 5 minutes or not answered within 20, it is closed; a late answer still counts.
93. **Muse opens in its own app.** Meta's API would need a second key and account, and Muse already works in the ERP from there; its bubble shows that work.
94. **Bubbles name the kind of work, never a customer,** and both founders see them. What a founder typed is only for that founder.
95. **Office chats are erased after 30 days,** and at once when someone they name or link to is anonymised. They are a means, not a record: what Claude saved is in the ERP itself (GDPR art. 5(1)(c) and (e)).
96. **Between jobs they take breaks:** jokes, songs, dances, lunch from 12:00 to 15:00, and a party together a few times an hour, more often on Friday from 17:00. It follows the clock, so both founders see the same without anything being stored. The button between the offices starts a party for whoever isn't working; only the founder who pressed it sees that one. Work and an open chat come first, nothing moves under `prefers-reduced-motion`, and screen readers aren't told.

## Send page: emails, calls, invoices and quotes

97. **Everything a customer gets is shown first and goes to one customer at a time.** There is no bulk mail: the privacy policy allows marketing only with consent. A text with an open gap (`{documents}`) isn't sent, and a founder can send at most 60 emails an hour.
98. **Templates:** four starter ones in Spanish, Catalan, English and Dutch, plus their own. An own template keeps one general text, which every trade name and language falls back on until it has its own.
99. **One shared Google calendar, "Studex",** made by the app in the account that is connected in Settings. The app can only see and change that calendar (`calendar.app.created`), nothing else in the account. Changes made by hand in Google don't come back to the app.
100.  **Google first, then the email.** Without a Meet link nothing is sent, and if the email fails the event is taken out again, so the customer and the calendar never disagree. For a cancellation the customer hears first. What an interruption leaves half done is put right by the hourly run.
101.  **The customer isn't a guest of the event,** so Google never gets their address. They ask to join, and with a personal Google account only the one that made the meeting can let them in, so it must be an account both founders can sign in to.
102.  **Issue and send** first issues and then sends. If the email fails, the invoice stays issued and the page says so. The number and due date are filled in when it is sent.
103.  **Under 16,** the app proposes the parent's address, because the privacy policy asks them to have a parent contact us. Without one it asks for it.
104.  **Calls and privacy:** Google is on the sub-processors page while the calendar is connected. The access is stored encrypted with a key made from `AUTH_SECRET` (changing that secret means connecting again) and is left out of the full export. A person with a call to come can't be deleted or anonymised. Anonymising takes their calls out of Google as well, with the hourly run; while Google is disconnected they wait there, and Settings says so. After connecting a different account, what is in the old one's calendar is removed by hand.
105.  **A call counts as contact** for the 12 months, from the day it takes place, or from the day it was cancelled.

## The website's quiz (after phase 6)

106.  **`/api/quiz` is open to the website only.** The study quiz on studexconsulting.eu posts each result from the student's browser: the address, the language and the names of the areas and answers. Names that aren't in the quiz are refused, so nobody can use it to send a text of their own.
107.  **The words come from the website** (`data/quiz.json`), read for every result. Changing the quiz there needs no change here, as long as it keeps its format.
108.  **One automatic email per result** goes to the student, in the language of the page: their areas and an invitation to the free call through the website's WhatsApp link. It offers to reply only when the Studex trade name has a reply address. Both founders get the result with the answers; replying writes to the student.
109.  **Nothing gets lost:** when the app can't take a result (too many, no email service, website data unreadable) it says so and the website sends it through its contact form.
110.  **Limits:** 20 results an hour from one place, 3 a day for one address, and none once 75 emails have left that day. Resend's free plan sends 100 a day, and sign-in links and reminders need the rest.
111.  **No contact is created.** The addresses are only in the record of sent emails, and those rows are deleted after 12 months, like enquiries (87).

## The website's guides and visits (after phase 6)

112.  **`/api/guides` takes the free guides form.** Same door as the quiz: only from studexconsulting.eu, 20 an hour from one place, 3 a day for one address, none once 75 emails have left that day. When it can't, the website uses its contact form service, and the request isn't kept here as well.
113.  **The email holds the guides and nothing else:** no call, no offer, and nothing the visitor typed. The links are to the PDFs on the website.
114.  **Consent is kept as given:** whether the box was ticked, the text next to it as it was shown, and the date. Only those people may be written to about services. The Website page lists the requests, and a founder can delete one there.
115.  **Requests are deleted after 12 months**, with the record of their emails. Who ticked the box stays until they unsubscribe, as the privacy policy says; a founder then deletes the request. Everything goes at once when the contact with that address is anonymised.
116.  **Visits are only daily totals** (`site_counts`): page, language, referring host, utm tags, kind of device. No row per visit, no time, no address, no identifier, nothing stored in the browser. So nobody can be followed from page to page: a WhatsApp click on a second page can't be tied to the campaign that brought the person in.
117.  **No limit per visitor on visits,** because that needs their address. There is one limit for all, 3,000 an hour. The totals can be inflated by someone who wants to; they are a guide, not accounts. Robots that say so aren't counted.

## Quotes signed as contracts (after phase 6)

118. **Two kinds of quote.** `contract`: a new Studex quote to a private person, sent together with the general conditions and signed. `simple`: everything else (Faro, organisations, and every quote from before), which works as it always did. The kind is fixed when the quote is sent.
119. **The conditions are the founders' text, not ours.** They are imported word for word; only the gaps for company data are filled in, from Settings. The app never writes or translates them, and without a version in force in the quote's language nothing can be sent. The seed adds the Spanish text as a draft, and a founder puts it into force.
120. **What was sent doesn't change.** The conditions, the contract and each signature are locked by triggers (migration 0018). The contract keeps its own copy of everything it shows, and the PDF is stored with its SHA-256.
121. **Final prices.** Private persons see one total with tax included. A price can be typed with VAT included, and then the total is exactly that at any rate; the VAT is taken out of it. The rate is never decided by the app: the plans carry the catalogue's usual code until the founders say otherwise.
122. **Payments** add up to the total. By default half at the start and half when the application is sent. When its moment comes, a payment becomes a draft invoice; nothing is issued or sent. If the customer didn't ask for an early start, the first one waits until the 14 days are over.
123. **One link per person:** 256 random bits, of which only the hash is stored, with an end date, and it can be cancelled. A new version cancels the links at once. A complete contract stays in force until its new version is complete.
124. **Under 18, two signatures,** the student's and the guardian's, each with their own link and email. The age is asked for before sending, and two people can't share an address.
125. **The last signature is ours,** and that is the day of the contract. Either founder can sign; if they aren't the owner of the eenmanszaak in Settings, the app says so first.
126. **Proof of a signature:** name, email, time (Amsterdam), the boxes with their text, the version of the conditions, and the SHA-256 of the PDF that was on the screen. No IP address (founder's choice, 26 December 2026): it proves little next to a private link sent to that person's inbox, and it is one more piece of personal data. The IP is only used for a moment to slow down robots.
127. **The button** says that signing means having to pay, as art. 6:230v(3) BW asks. The boxes are never ticked beforehand.
128. **14 days, counted from the day after the contract.** If the last one is a Saturday, a Sunday or an official holiday, the next working day (Algemene termijnenwet). Until then the quote, the project and its tasks say not to start, unless the customer asked for it.
129. **Withdrawing** works from the link in the emails and from the public page `/desistir`, in two steps, without an account or reasons, with an immediate receipt by email with date and time (art. 6:230oa BW). The public page never says whether it knows the contract; a founder matches it. The app reminds of the refund, due within 14 days. The amount is a founder's decision and the transfer is made by hand.
130. **Contracts are kept 7 years** after the year they end (founder's choice, 26 December 2026), also when the person is anonymised, because they are the basis of the invoices and the proof if there is a dispute. A contract that never became complete is erased with the person. The export of a person includes the contracts they signed as a guardian, without anybody's links or the other person's drawn signature as a separate file.
131. **Assistants only draft.** `draft_quote` accepts the payments, the guardian and what is included, and answers what is still missing. Sending and signing need a founder in the app.
132. **A preview never touches the production database** (`lib/deploy-env.ts`). On 26 December 2026 the first push of this branch ran migrations 0017 and 0018 and the catalogue seed on the real database, because Vercel shared it with previews and the project had just been linked to GitHub. They only add things and the previous version works with them. Now a preview needs its own address or the build stops.

## Open items

- **Contracts:** only the Spanish conditions exist. The site doesn't say what the plans leave out, so that part of the contract is empty until somebody fills it in.

- **Logos**: Studex uses the PNG logo and the icon from studexconsulting.eu. The Studex SVGs and all Faro logos are still missing (placeholders). Drop them into `brand/<name>/logos` and run `pnpm tokens`.
- **Seed data** (company name, KvK, addresses, the two users) is fictional; edit it in Settings.
