import { AccountingRpcs } from "./accounting/accounting.contracts.ts";
import { SignInMethodsRpcs } from "./identity/sign-in-methods.rpcs.ts";
import { HealthRpcs } from "./system/health.rpcs.ts";

export class AppRpcs extends HealthRpcs.merge(SignInMethodsRpcs, AccountingRpcs) {}
