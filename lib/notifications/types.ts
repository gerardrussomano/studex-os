export const NOTIFICATION_TYPES = [
  "task.delegated",
  "task.commented",
  "task.completed",
  "reminder.due",
  "quote.accepted",
  "contract.signed",
  "contract.completed",
  "contract.withdrawn",
  "contract.invoice",
  "contract.refund",
  "invoice.paid",
  "invoice.recurring",
  "digest.daily",
  "digest.weekly",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export function channelPrefs(
  prefs: Record<string, { email: boolean; inApp: boolean }> | null,
  type: NotificationType,
) {
  return prefs?.[type] ?? { email: true, inApp: true };
}
