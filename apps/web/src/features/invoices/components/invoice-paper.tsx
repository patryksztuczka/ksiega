import { formatBankAccountNumber } from "@ksiega/domain/accounting/bank-account";
import type { InvoiceDocument } from "@ksiega/domain/accounting/invoice";
import type { KsefEnvironment } from "@ksiega/domain/accounting/ksef";
import type { KsefNumber } from "@ksiega/domain/accounting/revenue-entry";
import { Skeleton } from "@ksiega/ui/components/skeleton";
import type { DateTime } from "effect";
import { Fragment } from "react";
import type { ReactNode } from "react";

import { formatDatePl } from "../../accounting/index.ts";
import {
  addressLines,
  formatChangedAt,
  formatMinor,
  formatQuantityWithUnit,
  isTestEnvironment,
  KSEF_ENVIRONMENT_NAMES,
  taxIdentifierLabel,
  vatSentence,
} from "./invoice-format.ts";
import { KsefQrCode } from "./ksef-qr-code.tsx";

const CAPTION = "text-[11.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase";

const Party = ({
  caption,
  name,
  lines,
}: {
  readonly caption: string;
  readonly name: string;
  readonly lines: ReadonlyArray<string | undefined>;
}) => (
  <div className="grid content-start gap-0.5">
    <div className={`${CAPTION} pb-1`}>{caption}</div>
    <b className="font-semibold text-pretty">{name}</b>
    {lines.map((line) => (line === undefined ? undefined : <span key={line}>{line}</span>))}
  </div>
);

const HeadCell = ({
  className,
  children,
}: {
  readonly className?: string;
  readonly children: ReactNode;
}) => (
  <th scope="col" className={`${CAPTION} pb-2.5 text-left font-semibold ${className ?? ""}`}>
    {children}
  </th>
);

interface KsefAcceptance {
  readonly number: KsefNumber;
  readonly acceptedAt: DateTime.Utc;
  readonly environment: KsefEnvironment;
  readonly link: string | undefined;
}

const QR_SIZE = "size-[116px] print:size-[32mm]";

const KsefStamp = ({ number, link }: Pick<KsefAcceptance, "number" | "link">) => (
  <div className="grid w-[148px] shrink-0 justify-items-center gap-1.5 text-center print:w-[40mm]">
    {link === undefined ? (
      <Skeleton className={`${QR_SIZE} rounded-md print:hidden`} />
    ) : (
      <a
        href={link}
        target="_blank"
        rel="noreferrer"
        aria-label="Sprawdź tę fakturę w KSeF"
        className="rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
      >
        <KsefQrCode link={link} className={QR_SIZE} />
      </a>
    )}
    <span className="font-mono text-[10px] leading-snug text-foreground print:text-[7.5pt]">
      {number.split("-").map((part, index, parts) => (
        <Fragment key={`${String(index)}-${part}`}>
          {part}
          {index === parts.length - 1 ? undefined : (
            <>
              -<wbr />
            </>
          )}
        </Fragment>
      ))}
    </span>
  </div>
);

export const InvoicePaper = ({
  document,
  ksef,
}: {
  readonly document: InvoiceDocument;
  readonly ksef?: KsefAcceptance;
}) => {
  const { seller, buyer, bankAccount, currency } = document;

  return (
    <article
      aria-label={`Faktura ${document.number}`}
      className="print-invoice grid gap-7 rounded-lg bg-card p-6 text-[14px] leading-relaxed shadow-card sm:gap-8 sm:p-9 print:gap-8 print:rounded-none print:p-0 print:text-[10.5pt] print:shadow-none"
    >
      <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-5">
        <div className="grid min-w-0 gap-2">
          {ksef !== undefined && isTestEnvironment(ksef.environment) ? (
            <p className="w-fit rounded-md border border-dashed border-foreground/40 px-2 py-0.5 text-[11.5px] font-semibold tracking-[0.06em] uppercase">
              Faktura próbna · {KSEF_ENVIRONMENT_NAMES[ksef.environment]} KSeF
            </p>
          ) : undefined}
          <h3 className="text-2xl leading-tight font-semibold tracking-tight break-words">
            Faktura {document.number}
          </h3>
          <p className="text-muted-foreground">
            Wystawiona {formatDatePl(document.issueDate)}
            <br />
            Data sprzedaży {formatDatePl(document.saleDate)}
            {ksef === undefined ? undefined : (
              <>
                <br />
                Przyjęta w KSeF {formatChangedAt(ksef.acceptedAt)}
              </>
            )}
          </p>
        </div>
        {ksef === undefined ? undefined : <KsefStamp number={ksef.number} link={ksef.link} />}
      </header>

      <div className="grid gap-6 sm:grid-cols-2 print:grid-cols-2">
        <Party
          caption="Sprzedawca"
          name={seller.name}
          lines={[...addressLines(seller.address), `NIP ${seller.nip}`]}
        />
        <Party
          caption="Nabywca"
          name={buyer.name}
          lines={[...addressLines(buyer.address), taxIdentifierLabel(buyer.taxIdentifier)]}
        />
      </div>

      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-border">
            <HeadCell>Nazwa</HeadCell>
            <HeadCell className="hidden pl-4 text-right sm:table-cell print:table-cell">
              Ilość
            </HeadCell>
            <HeadCell className="hidden pl-4 text-right sm:table-cell print:table-cell">
              Cena
            </HeadCell>
            <HeadCell className="pl-4 text-right">Wartość</HeadCell>
          </tr>
        </thead>
        <tbody>
          {document.lines.map((line, index) => (
            <tr
              key={`${String(index)}-${line.name}`}
              className="border-b border-border/70 align-top"
            >
              <td className="py-3 text-pretty">
                {line.name}
                <span className="figure block text-[13px] text-muted-foreground sm:hidden print:hidden">
                  {formatQuantityWithUnit(line.quantity, line.unit)} ×{" "}
                  {formatMinor(line.unitPriceMinor, currency)}
                </span>
              </td>
              <td className="figure hidden py-3 pl-4 text-right whitespace-nowrap sm:table-cell print:table-cell">
                {formatQuantityWithUnit(line.quantity, line.unit)}
              </td>
              <td className="figure hidden py-3 pl-4 text-right whitespace-nowrap sm:table-cell print:table-cell">
                {formatMinor(line.unitPriceMinor, currency)}
              </td>
              <td className="figure py-3 pl-4 text-right font-medium whitespace-nowrap">
                {formatMinor(line.valueMinor, currency)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div className="grid min-w-0 gap-1 text-muted-foreground">
          <span>{vatSentence(document.vat)}</span>
          <span>
            {document.paidOn === null
              ? `Płatność przelewem do ${formatDatePl(document.paymentDueDate)}`
              : `Zapłacono ${formatDatePl(document.paidOn)}`}
          </span>
          <span className="font-mono text-[13px] break-all text-foreground">
            {formatBankAccountNumber(bankAccount.accountNumber)}
          </span>
          {bankAccount.bankName === null && bankAccount.swift === null ? undefined : (
            <span>
              {[
                bankAccount.bankName,
                bankAccount.swift === null ? null : `SWIFT ${bankAccount.swift}`,
              ]
                .filter((part) => part !== null)
                .join(" · ")}
            </span>
          )}
        </div>
        <div className="ml-auto grid gap-0.5 text-right">
          <div className={CAPTION}>Do zapłaty</div>
          <b className="figure text-[26px] leading-tight font-semibold whitespace-nowrap">
            {formatMinor(document.totalMinor, currency)}
          </b>
        </div>
      </div>

      {document.notes === null ? undefined : (
        <div className="grid gap-1 border-t border-border pt-5">
          <div className={CAPTION}>Uwagi</div>
          <p className="text-pretty whitespace-pre-line">{document.notes}</p>
        </div>
      )}
    </article>
  );
};
