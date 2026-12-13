import { AccountingRpcs } from "./accounting/accounting.contracts.ts";
import { SignInMethodsRpcs } from "./identity/sign-in-methods.rpcs.ts";
import { HealthRpcs } from "./system/health.rpcs.ts";
import { TodosRpcs } from "./todos/todos.contracts.ts";

export class AppRpcs extends HealthRpcs.merge(SignInMethodsRpcs, TodosRpcs, AccountingRpcs) {}
