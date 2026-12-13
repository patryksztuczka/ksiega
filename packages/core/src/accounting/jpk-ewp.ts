import { JpkEwpExport } from "@ksiega/domain/accounting/jpk-ewp";
import type { JpkPurpose } from "@ksiega/domain/accounting/jpk-ewp";
import { formatGroszeDecimal, Grosze } from "@ksiega/domain/accounting/money";
import type { IsoDate } from "@ksiega/domain/accounting/money";
import type { RevenueEntry } from "@ksiega/domain/accounting/revenue-entry";
import type { TaxpayerProfile } from "@ksiega/domain/accounting/taxpayer-profile";
import { DateTime } from "effect";

const JPK_EWP_NAMESPACE = "http://jpk.mf.gov.pl/wzor/2024/10/30/10301/";

const ETD_NAMESPACE = "http://crd.gov.pl/xml/schematy/dziedzinowe/mf/2022/01/05/eD/DefinicjeTypy/";

const escapeXml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");

const formatUtcDateTimeSeconds = (instant: DateTime.Utc): string =>
  `${DateTime.formatIso(instant).slice(0, 19)}Z`;

const bookingDeadlineFor = (revenueDate: string): string => {
  const year = Number(revenueDate.slice(0, 4));
  const month = Number(revenueDate.slice(5, 7));

  return month === 12
    ? `${String(year + 1)}-01-20`
    : `${String(year)}-${String(month + 1).padStart(2, "0")}-20`;
};

const optionalTag = (indent: string, name: string, value: string | null): ReadonlyArray<string> =>
  value === null ? [] : [`${indent}<${name}>${escapeXml(value)}</${name}>`];

export const buildJpkEwpExport = (
  profile: TaxpayerProfile,
  entries: ReadonlyArray<RevenueEntry>,
  dateFrom: IsoDate,
  dateTo: IsoDate,
  purpose: JpkPurpose,
  generatedAt: DateTime.Utc,
): JpkEwpExport => {
  const totalRevenueGrosze = entries.reduce((sum, entry) => sum + entry.amountGrosze, 0);
  const warnings: Array<string> = [];

  for (const entry of entries) {
    const deadline = bookingDeadlineFor(entry.revenueDate);

    if (entry.entryDate > deadline) {
      warnings.push(
        `Wpis ${entry.documentNumber} ma datę wpisu (${entry.entryDate}) po ustawowym terminie 20. dnia kolejnego miesiąca (${deadline}).`,
      );
    }

    if (entry.counterpartyTaxId !== null && entry.counterpartyCountryCode === null) {
      warnings.push(
        `Wpis ${entry.documentNumber} ma NIP/ID kontrahenta (${entry.counterpartyTaxId}) bez kodu kraju (K_6).`,
      );
    }
  }

  const lines: Array<string> = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<JPK xmlns="${JPK_EWP_NAMESPACE}" xmlns:etd="${ETD_NAMESPACE}">`,
    "  <Naglowek>",
    '    <KodFormularza kodSystemowy="JPK_EWP (4)" wersjaSchemy="1-0">JPK_EWP</KodFormularza>',
    "    <WariantFormularza>4</WariantFormularza>",
    `    <CelZlozenia>${purpose}</CelZlozenia>`,
    `    <DataWytworzeniaJPK>${formatUtcDateTimeSeconds(generatedAt)}</DataWytworzeniaJPK>`,
    `    <DataOd>${dateFrom}</DataOd>`,
    `    <DataDo>${dateTo}</DataDo>`,
    `    <KodUrzedu>${profile.taxOfficeCode}</KodUrzedu>`,
    "  </Naglowek>",
    '  <Podmiot1 rola="Podatnik">',
    "    <OsobaFizyczna>",
    `      <etd:NIP>${profile.nip}</etd:NIP>`,
    `      <etd:ImiePierwsze>${escapeXml(profile.firstName)}</etd:ImiePierwsze>`,
    `      <etd:Nazwisko>${escapeXml(profile.lastName)}</etd:Nazwisko>`,
    `      <etd:DataUrodzenia>${profile.birthDate}</etd:DataUrodzenia>`,
    ...optionalTag("      ", "Email", profile.email),
    ...optionalTag("      ", "Telefon", profile.phone),
    "    </OsobaFizyczna>",
    ...(profile.cashBasisPit ? ["    <Kasowy_PIT>1</Kasowy_PIT>"] : []),
    "  </Podmiot1>",
  ];

  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];

    if (entry === undefined) continue;

    lines.push(
      "  <EWPWiersz>",
      `    <K_1>${String(index + 1)}</K_1>`,
      `    <K_2>${entry.entryDate}</K_2>`,
      `    <K_3>${entry.revenueDate}</K_3>`,
      `    <K_4>${escapeXml(entry.documentNumber)}</K_4>`,
      ...optionalTag("    ", "K_5", entry.ksefNumber),
      ...optionalTag("    ", "K_6", entry.counterpartyCountryCode),
      ...optionalTag("    ", "K_7", entry.counterpartyTaxId),
      `    <K_8>${formatGroszeDecimal(entry.amountGrosze)}</K_8>`,
      `    <K_9>${entry.lumpSumRate}</K_9>`,
      ...optionalTag("    ", "K_10", entry.notes),
      "  </EWPWiersz>",
    );
  }

  lines.push(
    "  <EWPCtrl>",
    `    <LiczbaWierszy>${String(entries.length)}</LiczbaWierszy>`,
    `    <SumaPrzychodow>${formatGroszeDecimal(totalRevenueGrosze)}</SumaPrzychodow>`,
    "  </EWPCtrl>",
    "</JPK>",
    "",
  );

  return new JpkEwpExport({
    fileName: `JPK_EWP_4_${profile.nip}_${dateFrom}_${dateTo}.xml`,
    xml: lines.join("\n"),
    entryCount: entries.length,
    totalRevenueGrosze: Grosze.make(totalRevenueGrosze),
    generatedAt,
    warnings,
  });
};
