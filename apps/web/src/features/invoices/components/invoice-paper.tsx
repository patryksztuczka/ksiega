import { formatBankAccountNumber } from "@ksiega/domain/accounting/bank-account";
import type { InvoiceDocument } from "@ksiega/domain/accounting/invoice";
import type { ReactNode } from "react";

import { formatDatePl } from "../../accounting/index.ts";
import {
  addressLines,
  formatMinor,
  formatQuantityWithUnit,
  taxIdentifierLabel,
  vatSentence,
} from "./invoice-format.ts";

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

export const InvoicePaper = ({ document }: { readonly document: InvoiceDocument }) => {
  const { seller, buyer, bankAccount, currency } = document;

  return (
    <article
      aria-label={`Faktura ${document.number}`}
      className="grid gap-7 rounded-lg bg-card p-6 text-[14px] leading-relaxed shadow-card sm:gap-8 sm:p-9"
    >
      <header className="grid gap-2">
        <h3 className="text-2xl leading-tight font-semibold tracking-tight break-words">
          Faktura {document.number}
        </h3>
        <p className="text-muted-foreground">
          Wystawiona {formatDatePl(document.issueDate)}
          <br />
          Data sprzedaży {formatDatePl(document.saleDate)}
        </p>
      </header>

      <div className="grid gap-6 sm:grid-cols-2">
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
            <HeadCell className="hidden pl-4 text-right sm:table-cell">Ilość</HeadCell>
            <HeadCell className="hidden pl-4 text-right sm:table-cell">Cena</HeadCell>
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
                <span className="figure block text-[13px] text-muted-foreground sm:hidden">
                  {formatQuantityWithUnit(line.quantity, line.unit)} ×{" "}
                  {formatMinor(line.unitPriceMinor, currency)}
                </span>
              </td>
              <td className="figure hidden py-3 pl-4 text-right whitespace-nowrap sm:table-cell">
                {formatQuantityWithUnit(line.quantity, line.unit)}
              </td>
              <td className="figure hidden py-3 pl-4 text-right whitespace-nowrap sm:table-cell">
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
