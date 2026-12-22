export const ACTIVITIES = [
  "client_work",
  "sales",
  "marketing",
  "admin",
  "training",
  "travel",
] as const;
export type Activity = (typeof ACTIVITIES)[number];
/** "auto": billable when the project is charged by the hour; a fixed price already includes the work. */
export const BILLABLE = ["auto", "yes", "no"] as const;
export const REPORT_GROUPS = ["project", "customer", "user", "activity", "month"] as const;
export type ReportGroup = (typeof REPORT_GROUPS)[number];
