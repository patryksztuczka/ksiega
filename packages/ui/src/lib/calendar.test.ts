import { describe, expect, it } from "vite-plus/test";

import {
  epochMillis,
  formatTypedDate,
  monthGrid,
  parseTypedDate,
  shiftDays,
  shiftMonth,
  shiftMonthsClamped,
} from "./calendar.ts";

describe("parseTypedDate", () => {
  it("reads the Polish day-first notation with any common separator", () => {
    expect(parseTypedDate("21.04.2026")).toBe("2026-04-21");
    expect(parseTypedDate("1.4.2026")).toBe("2026-04-01");
    expect(parseTypedDate("21/04/2026")).toBe("2026-04-21");
    expect(parseTypedDate("21-04-2026")).toBe("2026-04-21");
    expect(parseTypedDate(" 21042026 ")).toBe("2026-04-21");
  });

  it("reads an ISO date", () => {
    expect(parseTypedDate("2026-04-21")).toBe("2026-04-21");
  });

  it("rejects a date that is unfinished or not in the calendar", () => {
    expect(parseTypedDate("21.04.20")).toBeUndefined();
    expect(parseTypedDate("31.04.2026")).toBeUndefined();
    expect(parseTypedDate("29.02.2026")).toBeUndefined();
    expect(parseTypedDate("")).toBeUndefined();
  });
});

describe("formatTypedDate", () => {
  it("shows an ISO date day first and nothing for an empty value", () => {
    expect(formatTypedDate("2026-04-21")).toBe("21.04.2026");
    expect(formatTypedDate("")).toBe("");
  });
});

describe("monthGrid", () => {
  it("starts on the Monday on or before the first day and spans six weeks", () => {
    const grid = monthGrid({ year: 2026, month: 4 });

    expect(grid).toHaveLength(42);
    expect(grid[0]).toEqual({ iso: "2026-03-30", day: 30, inMonth: false });
    expect(grid[2]).toEqual({ iso: "2026-04-01", day: 1, inMonth: true });
    expect(grid[41]?.iso).toBe("2026-05-10");
  });

  it("puts 1 January 1968, a Monday before the epoch, in the first column", () => {
    expect(monthGrid({ year: 1968, month: 1 })[0]?.iso).toBe("1968-01-01");
  });
});

describe("date shifts", () => {
  it("crosses month and year boundaries", () => {
    expect(shiftDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
  });

  it("counts leap days", () => {
    expect(shiftDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(shiftDays("2100-02-28", 1)).toBe("2100-03-01");
    expect(epochMillis("1970-01-02")).toBe(86_400_000);
    expect(epochMillis("2026-04-21")).toBe(Date.UTC(2026, 3, 21));
  });

  it("keeps the day within the target month", () => {
    expect(shiftMonthsClamped("2026-01-31", 1)).toBe("2026-02-28");
    expect(shiftMonthsClamped("2026-03-15", -1)).toBe("2026-02-15");
  });
});
