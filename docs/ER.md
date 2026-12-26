# Data model (ER overview)

Generated from the foreign keys of the migrated database (85 tables, 19 migrations). Each diagram shows one area; arrows point from the referencing table to the referenced one. `users` and `company` are referenced almost everywhere (created_by, owner, assignee) and are left out of the area diagrams after the first one to keep them readable.

Conventions: `id` is a UUID (except `company`, a single row with id 1, and `audit_log`, a bigserial); money columns end in `_cents` (integer); entity tables carry `created_at`/`updated_at` (timestamptz), join tables do not; contacts, organisations, projects, applications, tasks, files, invoices, quotes, payments and other user-facing records are soft-deleted via `deleted_at`; issued invoices are locked by database triggers (`db/migrations/0001_invoice_lock.sql`), and so are contracts that were sent, their signatures and the conditions a customer received (`0018_contract_locks.sql`).

## Auth and team

Tables: `accounts`, `sessions`, `users`, `verification_tokens`.

```mermaid
erDiagram
  users ||--o{ accounts : "user_id"
  users ||--o{ sessions : "user_id"
  verification_tokens
```

## Company, trade names and settings

Tables: `company`, `email_templates`, `number_sequences`, `provisional_assessment_instalments`, `provisional_assessments`, `public_holidays`, `settings`, `tax_rules`, `tax_year_overrides`, `trade_names`.

```mermaid
erDiagram
  trade_names ||--o{ email_templates : "trade_name_id"
  trade_names ||--o{ number_sequences : "trade_name_id"
  provisional_assessments ||--o{ provisional_assessment_instalments : "assessment_id"
  tax_rules ||--o{ tax_year_overrides : "rule_code"
  company
  public_holidays
  settings
```

## CRM

Tables: `activities`, `contact_tags`, `contacts`, `language_certificates`, `lead_stage_history`, `organisation_tags`, `organisations`, `tags`.

```mermaid
erDiagram
  contacts ||--o{ activities : "contact_id"
  organisations ||--o{ activities : "organisation_id"
  contacts ||--o{ contact_tags : "contact_id"
  tags ||--o{ contact_tags : "tag_id"
  organisations ||--o{ contacts : "organisation_id"
  contacts ||--o{ contacts : "payer_contact_id"
  organisations ||--o{ contacts : "payer_organisation_id"
  trade_names ||--o{ contacts : "trade_name_id"
  contacts ||--o{ language_certificates : "contact_id"
  contacts ||--o{ lead_stage_history : "contact_id"
  organisations ||--o{ organisation_tags : "organisation_id"
  tags ||--o{ organisation_tags : "tag_id"
  trade_names ||--o{ organisations : "trade_name_id"
```

## Catalogue

Tables: `services`.

```mermaid
erDiagram
  trade_names ||--o{ services : "trade_name_id"
```

## Projects and applications

Tables: `application_deadlines`, `applications`, `project_instalments`, `project_template_items`, `project_templates`, `projects`, `student_documents`.

```mermaid
erDiagram
  applications ||--o{ application_deadlines : "application_id"
  projects ||--o{ applications : "project_id"
  contacts ||--o{ applications : "student_contact_id"
  projects ||--o{ project_instalments : "project_id"
  project_templates ||--o{ project_template_items : "template_id"
  services ||--o{ project_templates : "service_id"
  trade_names ||--o{ project_templates : "trade_name_id"
  contacts ||--o{ projects : "customer_contact_id"
  organisations ||--o{ projects : "customer_organisation_id"
  services ||--o{ projects : "service_id"
  project_templates ||--o{ projects : "template_id"
  trade_names ||--o{ projects : "trade_name_id"
  contacts ||--o{ student_documents : "contact_id"
  projects ||--o{ student_documents : "project_id"
```

## Tasks and notifications

Tables: `labels`, `notifications`, `task_assignments`, `task_checklist_items`, `task_comments`, `task_labels`, `task_watchers`, `tasks`.

```mermaid
erDiagram
  tasks ||--o{ task_assignments : "task_id"
  tasks ||--o{ task_checklist_items : "task_id"
  tasks ||--o{ task_comments : "task_id"
  labels ||--o{ task_labels : "label_id"
  tasks ||--o{ task_labels : "task_id"
  tasks ||--o{ task_watchers : "task_id"
  contacts ||--o{ tasks : "contact_id"
  organisations ||--o{ tasks : "organisation_id"
  projects ||--o{ tasks : "project_id"
  tasks ||--o{ tasks : "recurrence_parent_id"
  project_template_items ||--o{ tasks : "template_item_id"
  notifications
```

## Calendar

Tables: `calendar_feeds`, `reminders`, `tax_events`.

```mermaid
erDiagram
  calendar_feeds
  reminders
  tax_events
```

## Time

Tables: `running_timers`, `time_entries`.

```mermaid
erDiagram
  projects ||--o{ running_timers : "project_id"
  tasks ||--o{ running_timers : "task_id"
  contacts ||--o{ time_entries : "contact_id"
  organisations ||--o{ time_entries : "organisation_id"
  projects ||--o{ time_entries : "project_id"
  tasks ||--o{ time_entries : "task_id"
```

## Documents

Tables: `file_tags`, `file_versions`, `files`, `folders`.

```mermaid
erDiagram
  files ||--o{ file_tags : "file_id"
  tags ||--o{ file_tags : "tag_id"
  files ||--o{ file_versions : "file_id"
  folders ||--o{ files : "folder_id"
  contacts ||--o{ folders : "contact_id"
  organisations ||--o{ folders : "organisation_id"
  folders ||--o{ folders : "parent_id"
  projects ||--o{ folders : "project_id"
```

## Book (expenses, bank, income)

Tables: `bank_accounts`, `bank_import_batches`, `bank_transactions`, `expense_categories`, `expense_files`, `expenses`, `manual_income`, `mileage_entries`.

```mermaid
erDiagram
  bank_accounts ||--o{ bank_import_batches : "bank_account_id"
  files ||--o{ bank_import_batches : "file_id"
  bank_accounts ||--o{ bank_transactions : "bank_account_id"
  bank_import_batches ||--o{ bank_transactions : "batch_id"
  expenses ||--o{ expense_files : "expense_id"
  files ||--o{ expense_files : "file_id"
  bank_transactions ||--o{ expenses : "bank_transaction_id"
  expense_categories ||--o{ expenses : "category_id"
  projects ||--o{ expenses : "project_id"
  trade_names ||--o{ expenses : "trade_name_id"
  bank_transactions ||--o{ manual_income : "bank_transaction_id"
  trade_names ||--o{ manual_income : "trade_name_id"
  projects ||--o{ mileage_entries : "project_id"
```

## Quotes and invoices

Tables: `invoice_lines`, `invoice_reminders`, `invoices`, `payments`, `quote_lines`, `quote_links`, `quote_payments`, `quote_signers`, `quotes`, `recurring_invoices`, `terms_versions`, `webhook_events`, `withdrawals`.

```mermaid
erDiagram
  invoices ||--o{ invoice_lines : "invoice_id"
  services ||--o{ invoice_lines : "service_id"
  invoices ||--o{ invoice_reminders : "invoice_id"
  invoices ||--o{ invoices : "credited_invoice_id"
  contacts ||--o{ invoices : "customer_contact_id"
  organisations ||--o{ invoices : "customer_organisation_id"
  files ||--o{ invoices : "pdf_file_id"
  projects ||--o{ invoices : "project_id"
  quotes ||--o{ invoices : "quote_id"
  trade_names ||--o{ invoices : "trade_name_id"
  bank_transactions ||--o{ payments : "bank_transaction_id"
  invoices ||--o{ payments : "invoice_id"
  quotes ||--o{ quote_lines : "quote_id"
  services ||--o{ quote_lines : "service_id"
  contacts ||--o{ quotes : "customer_contact_id"
  organisations ||--o{ quotes : "customer_organisation_id"
  files ||--o{ quotes : "pdf_file_id"
  projects ||--o{ quotes : "project_id"
  trade_names ||--o{ quotes : "trade_name_id"
  terms_versions ||--o{ quotes : "terms_version_id"
  files ||--o{ quotes : "signed_file_id"
  trade_names ||--o{ terms_versions : "trade_name_id"
  quotes ||--o{ quote_payments : "quote_id"
  invoices ||--o{ quote_payments : "invoice_id"
  quotes ||--o{ quote_signers : "quote_id"
  contacts ||--o{ quote_signers : "contact_id"
  files ||--o{ quote_signers : "signature_file_id"
  terms_versions ||--o{ quote_signers : "terms_version_id"
  quote_signers ||--o{ quote_links : "signer_id"
  quotes ||--o{ withdrawals : "quote_id"
  contacts ||--o{ recurring_invoices : "customer_contact_id"
  organisations ||--o{ recurring_invoices : "customer_organisation_id"
  projects ||--o{ recurring_invoices : "project_id"
  trade_names ||--o{ recurring_invoices : "trade_name_id"
  webhook_events
```

## Emails and calls to customers

Tables: `calls`, `google_calendar`, `message_templates`.

```mermaid
erDiagram
  contacts ||--o{ calls : "contact_id"
  organisations ||--o{ calls : "organisation_id"
  trade_names ||--o{ calls : "trade_name_id"
  users ||--o{ calls : "user_id"
  users ||--o{ message_templates : "created_by"
  users ||--o{ google_calendar : "connected_by"
```

## System

Tables: `audit_log`, `contract_templates`, `cron_runs`, `email_log`, `generated_documents`, `rate_limits`.

```mermaid
erDiagram
  trade_names ||--o{ contract_templates : "trade_name_id"
  files ||--o{ generated_documents : "file_id"
  projects ||--o{ generated_documents : "project_id"
  contract_templates ||--o{ generated_documents : "template_id"
  audit_log
  cron_runs
  email_log
  rate_limits
```

## Assistants

Tables: `assistants`, `assistant_tokens`, `assistant_actions`, `oauth_clients`, `office_jobs`, `office_tasks`.

```mermaid
erDiagram
  users ||--o| assistants : "user_id"
  users ||--o{ assistants : "created_by"
  assistants ||--o{ assistant_tokens : "assistant_id"
  oauth_clients ||--o{ assistant_tokens : "client_id"
  users ||--o{ assistant_tokens : "approved_by"
  assistants ||--o{ assistant_actions : "assistant_id"
  assistants ||--o{ office_jobs : "assistant_id"
  users ||--o{ office_jobs : "user_id"
  users ||--o| office_tasks : "user_id"
```
