import { assert, describe, it } from "@effect/vitest";
import { IsoDate } from "@ksiega/domain/accounting/money";
import { DocumentNumber } from "@ksiega/domain/accounting/revenue-entry";
import { Option } from "effect";

import { suggestNextInvoiceNumber } from "./invoice-number.ts";

const after = (previous: string, issueDate: string) =>
  suggestNextInvoiceNumber(Option.some(DocumentNumber.make(previous)), IsoDate.make(issueDate));

describe("suggestNextInvoiceNumber", () => {
  it("starts at 1 in the month of the issue date when there is no previous invoice", () => {
    assert.strictEqual(
      suggestNextInvoiceNumber(Option.none(), IsoDate.make("2026-07-03")),
      "1/07/2026",
    );
    assert.strictEqual(
      suggestNextInvoiceNumber(Option.none(), IsoDate.make("2026-12-31")),
      "1/12/2026",
    );
  });

  it("counts on within the month of a number/month/year pattern", () => {
    assert.strictEqual(after("12/07/2026", "2026-07-31"), "13/07/2026");
    assert.strictEqual(after("9/07/2026", "2026-07-01"), "10/07/2026");
  });

  it("starts again at 1 when the issue date is in another month", () => {
    assert.strictEqual(after("12/07/2026", "2026-08-01"), "1/08/2026");
    assert.strictEqual(after("12/12/2026", "2027-01-04"), "1/01/2027");
    assert.strictEqual(after("12/07/2026", "2027-07-15"), "1/07/2027");
  });

  it("counts within the year of a number/year pattern", () => {
    assert.strictEqual(after("5/2026", "2026-11-20"), "6/2026");
    assert.strictEqual(after("5/2026", "2027-01-02"), "1/2027");
  });

  it("keeps a prefix and zero padding", () => {
    assert.strictEqual(after("FV/007/07/2026", "2026-07-10"), "FV/008/07/2026");
    assert.strictEqual(after("FV/007/07/2026", "2026-08-10"), "FV/001/08/2026");
    assert.strictEqual(after("FV 099/2026", "2026-08-10"), "FV 100/2026");
  });

  it("adds one to the last run of digits of any other pattern", () => {
    assert.strictEqual(after("FV/2026/12/007", "2026-12-14"), "FV/2026/12/008");
    assert.strictEqual(after("FV/2026/12/999", "2026-12-14"), "FV/2026/12/1000");
    assert.strictEqual(after("2026-A7-K", "2027-01-02"), "2026-A8-K");
  });

  it("falls back to 1/MM/YYYY when the previous number has no digits or would grow too long", () => {
    assert.strictEqual(after("PIERWSZA", "2026-12-14"), "1/12/2026");
    assert.strictEqual(after(`${"X".repeat(253)}999`, "2026-12-14"), "1/12/2026");
  });
});
