import { expect, it } from "vitest";
import { surePairs } from "@/lib/bank/pairs";

const option = (id: string, days: number, sure = true) => ({ id, days, sure });

it("pairs a monthly cost with the payment of its own month", () => {
  const pairs = surePairs(
    new Map([
      ["nov-paid", [option("nov", 1), option("dec", -29)]],
      ["dec-paid", [option("nov", 31), option("dec", 1)]],
    ]),
  );
  expect(pairs).toEqual([
    ["nov-paid", "nov"],
    ["dec-paid", "dec"],
  ]);
});
it("leaves two equally likely records, or two claims on one record, to a person", () => {
  expect(surePairs(new Map([["t", [option("a", 0), option("b", 3)]]]))).toEqual([]);
  expect(
    surePairs(
      new Map([
        ["t1", [option("a", 0)]],
        ["t2", [option("a", 2)]],
      ]),
    ),
  ).toEqual([]);
});
it("ignores candidates that are only possible", () => {
  expect(surePairs(new Map([["t", [option("a", 0, false)]]]))).toEqual([]);
  expect(surePairs(new Map([["t", [option("a", 0), option("b", 0, false)]]]))).toEqual([
    ["t", "a"],
  ]);
});
