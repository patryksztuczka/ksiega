import { Config } from "effect";

export interface SenderAddress {
  readonly fromEmail: string;
  readonly fromName: string;
}

export const SenderAddressConfig = Config.all({
  fromEmail: Config.String("MAIL_FROM_EMAIL").pipe(Config.withDefault("noreply@ksiega.dev")),
  fromName: Config.String("MAIL_FROM_NAME").pipe(Config.withDefault("ksiega")),
});
