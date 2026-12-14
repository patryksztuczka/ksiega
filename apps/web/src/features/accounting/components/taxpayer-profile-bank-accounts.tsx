import { MAX_BANK_ACCOUNTS } from "@ksiega/domain/accounting/taxpayer-profile";
import { Button } from "@ksiega/ui/components/button";
import { Field } from "@ksiega/ui/components/field";
import { Input } from "@ksiega/ui/components/input";
import { Select } from "@ksiega/ui/components/select";
import { PlusIcon, Trash2Icon } from "lucide-react";

import {
  freeBankAccountCurrencies,
  tidyBankAccountNumber,
  tidySwiftCode,
} from "./taxpayer-profile-draft.ts";
import type { BankAccountDraft, BankAccountField } from "./taxpayer-profile-draft.ts";

export const bankAccountFieldId = (id: number, field: BankAccountField | "currency"): string =>
  `prof-account-${String(id)}-${field}`;

interface BankAccountsEditorProps {
  readonly accounts: ReadonlyArray<BankAccountDraft>;
  readonly errorOf: (id: number, field: BankAccountField) => string | undefined;
  readonly onType: (accounts: ReadonlyArray<BankAccountDraft>) => void;
  readonly onPick: (accounts: ReadonlyArray<BankAccountDraft>) => void;
  readonly onLeave: (id: number, field: BankAccountField) => void;
  readonly onAdd: () => void;
  readonly onRemove: (id: number) => void;
}

export const BankAccountsEditor = ({
  accounts,
  errorOf,
  onType,
  onPick,
  onLeave,
  onAdd,
  onRemove,
}: BankAccountsEditorProps) => {
  const freeCurrencies = freeBankAccountCurrencies(accounts);
  const canAdd = freeCurrencies.length > 0 && accounts.length < MAX_BANK_ACCOUNTS;

  const patched = (id: number, patch: Partial<BankAccountDraft>) =>
    accounts.map((account) => (account.id === id ? { ...account, ...patch } : account));

  return (
    <>
      {accounts.length === 0 ? undefined : (
        <ul className="divide-y divide-border/70">
          {accounts.map((account) => {
            const numberError = errorOf(account.id, "accountNumber");
            const swiftError = errorOf(account.id, "swift");
            const bankNameError = errorOf(account.id, "bankName");

            const currencyOptions = [account.currency, ...freeCurrencies].map((currency) => ({
              value: currency,
              label: currency,
            }));

            return (
              <li
                key={account.id}
                aria-label={`Rachunek ${account.currency}`}
                className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-4 px-5 py-5 sm:grid-cols-[7.5rem_minmax(0,1fr)_auto] sm:px-6"
              >
                <Field
                  label="Waluta"
                  htmlFor={bankAccountFieldId(account.id, "currency")}
                  className="col-start-1 row-start-1"
                >
                  <Select
                    id={bankAccountFieldId(account.id, "currency")}
                    value={account.currency}
                    options={currencyOptions}
                    className="figure font-medium"
                    onValueChange={(currency) => {
                      onPick(patched(account.id, { currency }));
                    }}
                  />
                </Field>
                <Field
                  label="Numer rachunku"
                  htmlFor={bankAccountFieldId(account.id, "accountNumber")}
                  error={numberError}
                  className="col-span-2 row-start-2 sm:col-span-1 sm:col-start-2 sm:row-start-1"
                >
                  <Input
                    id={bankAccountFieldId(account.id, "accountNumber")}
                    className="figure"
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    placeholder="26 cyfr albo IBAN"
                    value={account.accountNumber}
                    aria-invalid={numberError !== undefined}
                    onChange={(event) => {
                      onType(patched(account.id, { accountNumber: event.target.value }));
                    }}
                    onBlur={() => {
                      const tidied = tidyBankAccountNumber(account.accountNumber);

                      if (tidied !== account.accountNumber) {
                        onType(patched(account.id, { accountNumber: tidied }));
                      }

                      onLeave(account.id, "accountNumber");
                    }}
                  />
                </Field>
                <div className="col-span-full row-start-3 grid grid-cols-1 gap-x-3 gap-y-4 sm:row-start-2 sm:grid-cols-2">
                  <Field
                    label="SWIFT/BIC"
                    htmlFor={bankAccountFieldId(account.id, "swift")}
                    hint="Opcjonalnie. Potrzebny płatnikom z zagranicy."
                    error={swiftError}
                  >
                    <Input
                      id={bankAccountFieldId(account.id, "swift")}
                      className="figure"
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      maxLength={16}
                      value={account.swift}
                      aria-invalid={swiftError !== undefined}
                      onChange={(event) => {
                        onType(patched(account.id, { swift: event.target.value }));
                      }}
                      onBlur={() => {
                        const tidied = tidySwiftCode(account.swift);

                        if (tidied !== account.swift) {
                          onType(patched(account.id, { swift: tidied }));
                        }

                        onLeave(account.id, "swift");
                      }}
                    />
                  </Field>
                  <Field
                    label="Nazwa banku"
                    htmlFor={bankAccountFieldId(account.id, "bankName")}
                    hint="Opcjonalnie."
                    error={bankNameError}
                  >
                    <Input
                      id={bankAccountFieldId(account.id, "bankName")}
                      autoComplete="off"
                      maxLength={100}
                      value={account.bankName}
                      aria-invalid={bankNameError !== undefined}
                      onChange={(event) => {
                        onType(patched(account.id, { bankName: event.target.value }));
                      }}
                      onBlur={() => {
                        onLeave(account.id, "bankName");
                      }}
                    />
                  </Field>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="col-start-2 row-start-1 mt-[21px] self-start text-muted-foreground hover:text-destructive sm:col-start-3"
                  aria-label={`Usuń rachunek ${account.currency}`}
                  onClick={() => {
                    onRemove(account.id);
                  }}
                >
                  <Trash2Icon aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {accounts.length > 0 && !canAdd ? undefined : (
        <div className="grid gap-4 px-5 py-5 sm:px-6">
          {accounts.length === 0 ? (
            <p className="text-sm leading-relaxed text-pretty text-muted-foreground">
              Nie masz jeszcze żadnego rachunku. Dodaj ten, na który klienci płacą za faktury.
            </p>
          ) : undefined}
          <button
            type="button"
            onClick={onAdd}
            className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-foreground/25 text-sm font-semibold text-muted-foreground transition-colors outline-none hover:border-foreground/45 hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25"
          >
            <PlusIcon aria-hidden="true" className="size-4" />
            Dodaj rachunek
          </button>
        </div>
      )}
    </>
  );
};
