import type { KsefEnvironment } from "@ksiega/domain/accounting/ksef";
import type { IsoDate } from "@ksiega/domain/accounting/money";
import type { Nip } from "@ksiega/domain/accounting/taxpayer-profile";

const VERIFICATION_HOSTS = {
  test: "https://qr-test.ksef.mf.gov.pl",
  demo: "https://qr-demo.ksef.mf.gov.pl",
  prod: "https://qr.ksef.mf.gov.pl",
} satisfies Record<KsefEnvironment, string>;

interface VerifiedInvoice {
  readonly environment: KsefEnvironment;
  readonly sellerNip: Nip;
  readonly issueDate: IsoDate;
  readonly sha256Base64Url: string;
}

export const ksefVerificationLink = ({
  environment,
  sellerNip,
  issueDate,
  sha256Base64Url,
}: VerifiedInvoice): string => {
  const [year = "", month = "", day = ""] = issueDate.split("-");

  return `${VERIFICATION_HOSTS[environment]}/invoice/${sellerNip}/${day}-${month}-${year}/${sha256Base64Url}`;
};
