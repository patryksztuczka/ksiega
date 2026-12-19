import {
  BankAccount,
  BankAccountNumber,
  BankName,
  SwiftCode,
} from "@ksiega/domain/accounting/bank-account";
import { BuyerName, BuyerTaxIdentifier, EuVatNumber } from "@ksiega/domain/accounting/buyer";
import {
  InvoiceNotes,
  ItemName,
  ItemUnit,
  QuantityThousandths,
  UnitPriceMinor,
} from "@ksiega/domain/accounting/invoice";
import type { InvoiceDraftContent, InvoiceItemDraft } from "@ksiega/domain/accounting/invoice";
import { CurrencyCode, IsoDate } from "@ksiega/domain/accounting/money";
import {
  City,
  CountryCode,
  PostalAddress,
  PostalCode,
  Street,
} from "@ksiega/domain/accounting/postal-address";
import { CounterpartyTaxId, DocumentNumber } from "@ksiega/domain/accounting/revenue-entry";
import { TaxOfficeCode } from "@ksiega/domain/accounting/tax-offices";
import {
  AccidentRateBps,
  BusinessName,
  ContactEmail,
  FirstName,
  LastName,
  Nip,
  TaxpayerProfile,
} from "@ksiega/domain/accounting/taxpayer-profile";
import { DateTime } from "effect";

export const address = (countryCode: string, street: string, postalCode: string, city: string) =>
  new PostalAddress({
    countryCode: CountryCode.make(countryCode),
    street: Street.make(street),
    postalCode: PostalCode.make(postalCode),
    city: City.make(city),
  });

export const polishNip = (nip: string) =>
  BuyerTaxIdentifier.cases.PolishNip.make({ nip: Nip.make(nip) });

export const euVat = (number: string) =>
  BuyerTaxIdentifier.cases.EuVat.make({ number: EuVatNumber.make(number) });

export const foreignTaxId = (value: string) =>
  BuyerTaxIdentifier.cases.Foreign.make({ value: CounterpartyTaxId.make(value) });

export const noTaxId = BuyerTaxIdentifier.cases.None.make({});

export const plnAccount = new BankAccount({
  currency: CurrencyCode.make("PLN"),
  accountNumber: BankAccountNumber.make("61109010140000071219812874"),
  swift: null,
  bankName: BankName.make("Santander"),
});

export const eurAccount = new BankAccount({
  currency: CurrencyCode.make("EUR"),
  accountNumber: BankAccountNumber.make("PL27114020040000300201355387"),
  swift: SwiftCode.make("BREXPLPWMBK"),
  bankName: null,
});

export const usdAccount = new BankAccount({
  currency: CurrencyCode.make("USD"),
  accountNumber: BankAccountNumber.make("27114020040000300201355387"),
  swift: SwiftCode.make("BREXPLPWMBK"),
  bankName: BankName.make("mBank S.A."),
});

export const sellerAddress = address("PL", "ul. Prosta 12/3", "00-950", "Warszawa");

export const sellerProfile = (
  overrides: Partial<ConstructorParameters<typeof TaxpayerProfile>[0]> = {},
): TaxpayerProfile =>
  new TaxpayerProfile({
    nip: Nip.make("5261040828"),
    firstName: FirstName.make("Jan"),
    lastName: LastName.make("Kowalski"),
    birthDate: IsoDate.make("1990-05-15"),
    taxOfficeCode: TaxOfficeCode.make("1435"),
    email: null,
    phone: null,
    isVatPayer: false,
    cashBasisPit: false,
    settlementPeriod: "monthly",
    defaultRate: "12",
    accidentRateBps: AccidentRateBps.make(167),
    healthCalcMethod: "progressive",
    priorYearRevenueGrosze: null,
    mainPkdCode: null,
    otherPkdCodes: [],
    businessName: BusinessName.make("Jan Kowalski Software"),
    businessAddress: sellerAddress,
    bankAccounts: [plnAccount, eurAccount],
    vatExemptionBasis: "art113_1",
    updatedAt: DateTime.makeUnsafe("2026-12-01T09:00:00.000Z"),
    ...overrides,
  });

export const item = (
  name: string,
  quantityThousandths: number,
  unitPriceMinor: number,
): InvoiceItemDraft => ({
  name: ItemName.make(name),
  quantity: QuantityThousandths.make(quantityThousandths),
  unit: ItemUnit.make("godz."),
  unitPriceMinor: UnitPriceMinor.make(unitPriceMinor),
});

export const draftContent = (
  overrides: Partial<InvoiceDraftContent> = {},
): InvoiceDraftContent => ({
  number: DocumentNumber.make("12/12/2026"),
  issueDate: IsoDate.make("2026-12-14"),
  saleDate: IsoDate.make("2026-12-10"),
  paymentDueDate: IsoDate.make("2026-12-28"),
  lumpSumRate: "12",
  vatTreatment: "exempt",
  currency: CurrencyCode.make("PLN"),
  buyerId: null,
  buyer: {
    name: BuyerName.make("Acme sp. z o.o."),
    taxIdentifier: polishNip("1132191233"),
    address: address("PL", "ul. Długa 5", "31-147", "Kraków"),
    email: ContactEmail.make("faktury@acme.example"),
  },
  items: [item("Programowanie", 1500, 20_000), item("Konsultacja", 333, 10_000)],
  notes: InvoiceNotes.make("Dziękuję za współpracę"),
  paidOn: null,
  ...overrides,
});
