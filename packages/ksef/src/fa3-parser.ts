import { KsefInvoiceLine } from "@ksiega/domain/accounting/ksef";
import { Grosze, IsoDate, parseDecimalToGrosze } from "@ksiega/domain/accounting/money";
import { CountryCode } from "@ksiega/domain/accounting/postal-address";
import { CounterpartyTaxId } from "@ksiega/domain/accounting/revenue-entry";
import { Option } from "effect";

const decodeXmlEntities = (value: string): string =>
  value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");

const extractTag = (xml: string, localName: string): Option.Option<string> => {
  const pattern = new RegExp(
    `<(?:[A-Za-z0-9_-]+:)?${localName}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[A-Za-z0-9_-]+:)?${localName}>`,
    "u",
  );

  const match = pattern.exec(xml);

  if (match?.[1] === undefined) return Option.none();

  const trimmed = decodeXmlEntities(match[1]).trim();

  return trimmed === "" ? Option.none() : Option.some(trimmed);
};

const extractAllTags = (xml: string, localName: string): ReadonlyArray<string> => {
  const pattern = new RegExp(
    `<(?:[A-Za-z0-9_-]+:)?${localName}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[A-Za-z0-9_-]+:)?${localName}>`,
    "gu",
  );

  const matches: Array<string> = [];
  let match = pattern.exec(xml);

  while (match !== null) {
    if (match[1] !== undefined) matches.push(match[1]);

    match = pattern.exec(xml);
  }

  return matches;
};

const toIsoDateOption = (raw: Option.Option<string>): Option.Option<IsoDate> =>
  Option.flatMap(raw, (value) =>
    /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/u.test(value)
      ? Option.some(IsoDate.make(value))
      : Option.none(),
  );

export interface ParsedFaInvoice {
  readonly saleDate: Option.Option<IsoDate>;
  readonly buyerCountryCode: Option.Option<CountryCode>;
  readonly buyerTaxId: Option.Option<CounterpartyTaxId>;
  readonly lines: ReadonlyArray<KsefInvoiceLine>;
}

export const parseFaInvoiceXml = (xml: string): ParsedFaInvoice => {
  const faBlock = Option.getOrElse(extractTag(xml, "Fa"), () => xml);
  const directSaleDate = toIsoDateOption(extractTag(faBlock, "P_6"));

  const periodEndDate = Option.flatMap(extractTag(faBlock, "OkresFa"), (period) =>
    toIsoDateOption(extractTag(period, "P_6_Do")),
  );

  const saleDate = Option.orElse(directSaleDate, () => periodEndDate);

  const podmiot2 = extractTag(xml, "Podmiot2");
  let buyerCountryCode: Option.Option<CountryCode> = Option.none();
  let buyerTaxId: Option.Option<CounterpartyTaxId> = Option.none();

  if (Option.isSome(podmiot2)) {
    const idBlock = Option.getOrElse(
      extractTag(podmiot2.value, "DaneIdentyfikacyjne"),
      () => podmiot2.value,
    );

    const nip = extractTag(idBlock, "NIP");
    const kodUe = extractTag(idBlock, "KodUE");
    const nrVatUe = extractTag(idBlock, "NrVatUE");
    const kodKraju = extractTag(idBlock, "KodKraju");
    const nrId = extractTag(idBlock, "NrID");

    if (Option.isSome(nip)) {
      buyerCountryCode = Option.some(CountryCode.make("PL"));
      buyerTaxId = Option.some(CounterpartyTaxId.make(nip.value.slice(0, 50)));
    } else if (Option.isSome(nrVatUe)) {
      buyerCountryCode = Option.flatMap(kodUe, (code) =>
        /^[A-Z]{2}$/u.test(code) ? Option.some(CountryCode.make(code)) : Option.none(),
      );
      buyerTaxId = Option.some(CounterpartyTaxId.make(nrVatUe.value.slice(0, 50)));
    } else if (Option.isSome(nrId)) {
      buyerCountryCode = Option.flatMap(kodKraju, (code) =>
        /^[A-Z]{2}$/u.test(code) ? Option.some(CountryCode.make(code)) : Option.none(),
      );
      buyerTaxId = Option.some(CounterpartyTaxId.make(nrId.value.slice(0, 50)));
    }
  }

  const lines = extractAllTags(faBlock, "FaWiersz").map((row) => {
    const name = Option.getOrElse(extractTag(row, "P_7"), () => "Pozycja faktury");
    const netRaw = Option.flatMap(extractTag(row, "P_11"), parseDecimalToGrosze);
    const grossRaw = Option.flatMap(extractTag(row, "P_11A"), parseDecimalToGrosze);
    const net = Option.getOrElse(netRaw, () => Option.getOrElse(grossRaw, () => 0));
    const gross = Option.getOrElse(grossRaw, () => net);

    return new KsefInvoiceLine({
      name,
      netGrosze: Grosze.make(net),
      grossGrosze: Grosze.make(gross),
    });
  });

  return { saleDate, buyerCountryCode, buyerTaxId, lines };
};
