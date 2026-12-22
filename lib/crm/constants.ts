export const LEAD_STAGES = [
  "new",
  "call_booked",
  "call_done",
  "proposal_sent",
  "won",
  "lost",
] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];
export const LEAD_SOURCES = [
  "instagram",
  "tiktok",
  "referral",
  "website",
  "whatsapp",
  "event",
  "school",
  "other",
] as const;
export const CONTACT_KINDS = ["student", "parent", "business", "other"] as const;
export const CERT_TYPES = ["ielts", "toefl", "cambridge", "other"] as const;
export const DOC_LOCALES = ["es", "ca", "en", "nl"] as const;
