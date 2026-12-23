/** Pure rules of an issued document's status. Client-safe. */
export type InvoiceStatus =
  "draft" | "issued" | "sent" | "partially_paid" | "paid" | "overdue" | "credited";

export function invoiceStatusOf(
  i: {
    kind: "invoice" | "credit_note";
    totalCents: number;
    paidCents: number;
    /** Sum of its credit notes: zero or negative. */
    creditedCents: number;
    dueDate: string | null;
    sent: boolean;
  },
  today: string,
): Exclude<InvoiceStatus, "draft"> {
  const base = i.sent ? "sent" : "issued";
  if (i.kind === "credit_note")
    return i.totalCents !== 0 && i.paidCents <= i.totalCents ? "paid" : base;
  const payable = i.totalCents + i.creditedCents;
  if (i.creditedCents < 0 && payable <= 0) return "credited";
  if (i.paidCents >= payable) return "paid";
  // Overdue wins over partly paid: the rest is what needs chasing.
  if (i.dueDate && i.dueDate < today) return "overdue";
  return i.paidCents > 0 ? "partially_paid" : base;
}
