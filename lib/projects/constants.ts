export const PROJECT_STATUSES = ["active", "on_hold", "completed", "cancelled"] as const;
export const APPLICATION_STATUSES = [
  "researching",
  "preparing",
  "submitted",
  "offer",
  "accepted",
  "rejected",
  "waitlist",
] as const;
export const PORTALS = ["studielink", "university_portal", "other"] as const;
export const DEADLINE_KINDS = [
  "application",
  "documents",
  "selection",
  "decision",
  "enrolment",
  "other",
] as const;
export const DOCUMENT_TYPES = [
  "passport",
  "id_card",
  "diploma",
  "transcript",
  "motivation_letter",
  "cv",
  "language_certificate",
  "reference_letter",
  "portfolio",
  "other",
] as const;
export const DOCUMENT_STATUSES = ["missing", "received", "approved"] as const;
/** The checklist a new student project starts with (PROMPT 5.3). */
export const DEFAULT_CHECKLIST = [
  "passport",
  "diploma",
  "transcript",
  "motivation_letter",
  "cv",
  "language_certificate",
  "reference_letter",
] as const;
export const TEMPLATE_ANCHORS = ["project_start", "target_intake", "first_deadline"] as const;
export const ASSIGN_TO = ["owner", "other", "both"] as const;
