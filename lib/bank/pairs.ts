interface Candidate {
  id: string;
  sure: boolean;
  /** Days between the record and the transaction. */
  days: number;
}
/** How much nearer in time a pair must be than any other to be beyond doubt. */
const CLEAR_DAYS = 14;

/**
 * Transactions and records that belong together beyond doubt: amount and name
 * agree, and no other candidate of either side is close in time. A
 * subscription of the same amount every month pairs month by month.
 */
export function surePairs(all: Map<string, Candidate[]>): [string, string][] {
  const pairs = [...all].flatMap(([txn, list]) =>
    list.filter((o) => o.sure).map((o) => ({ txn, id: o.id, gap: Math.abs(o.days) })),
  );
  return pairs
    .filter((p) =>
      pairs.every((q) => (q.txn === p.txn) === (q.id === p.id) || q.gap - p.gap >= CLEAR_DAYS),
    )
    .map((p) => [p.txn, p.id]);
}
