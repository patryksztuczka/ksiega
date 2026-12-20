import { useAtom } from "@effect/atom-react";
import { signInCodeResendWait } from "@ksiega/client-runtime/identity";
import { Button } from "@ksiega/ui/components/button";
import { Field } from "@ksiega/ui/components/field";
import { Input } from "@ksiega/ui/components/input";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";

import { m } from "../../../paraglide/messages.js";
import { Notice } from "../../../shared/feedback/notice.tsx";
import { useAuthGateway } from "../api/auth-gateway-context.tsx";
import { AuthPage, PRIMARY_ACTION } from "../components/auth-page.tsx";
import { RESEND_WAIT_SECONDS } from "./resend-wait.ts";
import { signInFailure } from "./sign-in-failure.ts";
import type { SignInFailure } from "./sign-in-failure.ts";

const CODE_LENGTH = 6;

const THROTTLED_WAIT_SECONDS = 60;

const digitsOf = (value: string) => value.replaceAll(/\D/g, "").slice(0, CODE_LENGTH);

export const SignInCodeForm = ({
  email,
  redirectTo,
  forMcpClient,
  onChangeEmail,
}: {
  readonly email: string;
  readonly redirectTo: string;
  readonly forMcpClient: boolean;
  readonly onChangeEmail: () => void;
}) => {
  const navigate = useNavigate();
  const gateway = useAuthGateway();
  const input = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"checking" | "resending" | undefined>(undefined);
  const [failure, setFailure] = useState<SignInFailure | undefined>(undefined);
  const [resent, setResent] = useState(false);
  const [resendWait, waitToResend] = useAtom(signInCodeResendWait);
  const secondsToResend = Option.getOrUndefined(AsyncResult.value(resendWait));

  useEffect(() => {
    input.current?.focus();
  }, []);

  const report = (next: SignInFailure) => {
    setFailure(next);

    if (next.kind === "expiredCode" || next.kind === "tooManyAttempts") waitToResend(0);
    else if (next.kind === "tooManyRequests") waitToResend(THROTTLED_WAIT_SECONDS);
  };

  const signIn = async (entered: string) => {
    setBusy("checking");
    setResent(false);

    const result = await gateway.signInWithCode(email, entered);

    if (result.ok && forMcpClient && result.url !== undefined) {
      gateway.followRedirect(result.url);
    } else if (result.ok) {
      await navigate(redirectTo);
    } else {
      report(signInFailure(result, forMcpClient));
      setCode("");
      setBusy(undefined);
      input.current?.focus();
    }
  };

  const resend = async () => {
    setBusy("resending");

    const result = await gateway.sendSignInCode(email);

    if (result.ok) {
      setFailure(undefined);
      setResent(true);
      setCode("");
      waitToResend(RESEND_WAIT_SECONDS);
    } else {
      setResent(false);
      report(signInFailure(result, forMcpClient));
    }

    setBusy(undefined);
    input.current?.focus();
  };

  const enter = (value: string) => {
    const entered = digitsOf(value);

    setCode(entered);

    if (entered.length === CODE_LENGTH && busy === undefined) void signIn(entered);
  };

  return (
    <AuthPage
      title={m.auth_code_title()}
      description={
        <>
          {m.auth_code_sent_to()}
          <span className="mt-1 flex flex-wrap items-baseline gap-x-3">
            <strong className="font-semibold [overflow-wrap:anywhere] text-foreground">
              {email}
            </strong>
            <button
              type="button"
              className="cursor-pointer rounded-sm text-sm font-medium text-foreground underline underline-offset-4 outline-none hover:text-brand focus-visible:ring-[3px] focus-visible:ring-ring/40"
              onClick={onChangeEmail}
            >
              {m.auth_change_email()}
            </button>
          </span>
        </>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();

          if (code.length === CODE_LENGTH && busy === undefined) void signIn(code);
        }}
      >
        <Field
          label={m.auth_code()}
          htmlFor="code"
          error={failure?.nextToField === true ? failure.message : undefined}
        >
          <Input
            ref={input}
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            className="h-16 pr-2 pl-[calc(0.5rem+0.4em)] text-center font-mono text-[28px] font-semibold tracking-[0.4em] tabular-nums md:text-[28px]"
            aria-invalid={failure?.nextToField === true ? true : undefined}
            readOnly={busy === "checking"}
            value={code}
            onChange={(event) => {
              enter(event.target.value);
            }}
          />
        </Field>
        {failure?.nextToField === false ? (
          <Notice tone="error">{failure.message}</Notice>
        ) : undefined}
        {resent ? <Notice tone="success">{m.auth_resent()}</Notice> : undefined}
        <Button
          type="submit"
          className={PRIMARY_ACTION}
          disabled={code.length !== CODE_LENGTH || busy !== undefined}
        >
          {busy === "checking" ? m.auth_code_checking() : m.auth_sign_in_submit()}
        </Button>
      </form>
      <p className="text-center text-sm text-pretty text-muted-foreground">
        {m.auth_no_mail_hint()}{" "}
        {secondsToResend !== undefined && secondsToResend > 0 ? (
          <span className="whitespace-nowrap tabular-nums">
            {m.auth_resend_in({ seconds: secondsToResend })}
          </span>
        ) : undefined}
        {secondsToResend === 0 && !resendWait.waiting ? (
          <Button
            type="button"
            variant="link"
            className="h-auto p-0"
            disabled={busy !== undefined}
            onClick={() => void resend()}
          >
            {m.auth_resend()}
          </Button>
        ) : undefined}
      </p>
    </AuthPage>
  );
};
