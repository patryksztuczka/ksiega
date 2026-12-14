import { describe, expect, it } from "@effect/vitest";
import { ksefVerificationLink } from "@ksiega/domain/accounting/ksef-verification";
import { IsoDate } from "@ksiega/domain/accounting/money";
import { Nip } from "@ksiega/domain/accounting/taxpayer-profile";

describe("the KSeF verification link of an invoice", () => {
  it("is the ministry's own example for its NIP, issue date and file hash", () => {
    expect(
      ksefVerificationLink({
        environment: "test",
        sellerNip: Nip.make("1111111111"),
        issueDate: IsoDate.make("2026-02-01"),
        sha256Base64Url: "UtQp9Gpc51y-u3xApZjIjgkpZ01js-J8KflSPW8WzIE",
      }),
    ).toBe(
      "https://qr-test.ksef.mf.gov.pl/invoice/1111111111/01-02-2026/UtQp9Gpc51y-u3xApZjIjgkpZ01js-J8KflSPW8WzIE",
    );
  });

  it.each([
    ["demo", "https://qr-demo.ksef.mf.gov.pl"],
    ["prod", "https://qr.ksef.mf.gov.pl"],
  ] as const)("leads to the %s environment's own host", (environment, host) => {
    expect(
      ksefVerificationLink({
        environment,
        sellerNip: Nip.make("5252248481"),
        issueDate: IsoDate.make("2026-12-14"),
        sha256Base64Url: "F3LcpwA6n9ohYWVylZuCy9Dfyft19RBPnWfTEXGJzGc",
      }),
    ).toBe(`${host}/invoice/5252248481/14-12-2026/F3LcpwA6n9ohYWVylZuCy9Dfyft19RBPnWfTEXGJzGc`);
  });
});
