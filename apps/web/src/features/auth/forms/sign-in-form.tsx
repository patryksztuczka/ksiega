import { useAtomMount, useAtomSet } from "@effect/atom-react";
import { effectTsResolver } from "@hookform/resolvers/effect-ts";
import { signInCodeResendWait } from "@ksiega/client-runtime/identity";
import { Button } from "@ksiega/ui/components/button";
import { useEffect, useState } from "react";
import { useForm, useFormState } from "react-hook-form";
import { useSearchParams } from "react-router";

import { m } from "../../../paraglide/messages.js";
import { Notice } from "../../../shared/feedback/notice.tsx";
import { useAuthGateway } from "../api/auth-gateway-context.tsx";
import { AuthPage, PRIMARY_ACTION } from "../components/auth-page.tsx";
import { SocialButtons } from "../components/social-buttons.tsx";
import { mcpClientRequest } from "../mcp-client-request.ts";
import { safeRedirectTo } from "../redirect-to.ts";
import { EmailForm } from "./auth-form.schema.ts";
import type { EmailFormValues, EmailInput } from "./auth-form.schema.ts";
import { FormField } from "./form-field.tsx";
import { RESEND_WAIT_SECONDS } from "./resend-wait.ts";
import { SignInCodeForm } from "./sign-in-code-form.tsx";
import { signInFailure } from "./sign-in-failure.ts";
import type { SignInFailure } from "./sign-in-failure.ts";

type Step =
  | { readonly kind: "email"; readonly email: string }
  | { readonly kind: "code"; readonly email: string };

const SignInEmailForm = ({
  email,
  forMcpClient,
  onCodeSent,
}: {
  readonly email: string;
  readonly forMcpClient: boolean;
  readonly onCodeSent: (email: string) => void;
}) => {
  const gateway = useAuthGateway();
  const waitToResend = useAtomSet(signInCodeResendWait);
  const [failure, setFailure] = useState<SignInFailure | undefined>(undefined);

  const form = useForm<EmailFormValues, unknown, EmailInput>({
    resolver: effectTsResolver(EmailForm),
    defaultValues: { email },
  });

  const { errors, isSubmitting } = useFormState({ control: form.control });

  useEffect(() => {
    form.setFocus("email");
  }, [form]);

  const onSubmit = form.handleSubmit(async (input) => {
    const result = await gateway.sendSignInCode(input.email);

    if (result.ok) {
      waitToResend(RESEND_WAIT_SECONDS);
      onCodeSent(input.email);
    } else {
      setFailure(signInFailure(result, forMcpClient));
    }
  });

  const fieldFailure = failure?.nextToField === true ? failure.message : undefined;

  return (
    <form noValidate className="flex flex-col gap-5" onSubmit={onSubmit}>
      <FormField
        id="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        label={m.auth_email()}
        error={errors.email === undefined ? fieldFailure : m.auth_email_invalid()}
        {...form.register("email")}
      />
      {failure?.nextToField === false ? <Notice tone="error">{failure.message}</Notice> : undefined}
      <Button type="submit" className={PRIMARY_ACTION} disabled={isSubmitting}>
        {m.auth_send_code()}
      </Button>
      <p className="text-center text-sm text-pretty text-muted-foreground">
        {m.auth_sign_in_first_time()}
      </p>
    </form>
  );
};

export const SignInPage = () => {
  const [searchParams] = useSearchParams();
  const redirectTo = safeRedirectTo(searchParams.get("redirectTo"));
  const forMcpClient = mcpClientRequest(searchParams) !== undefined;
  const [step, setStep] = useState<Step>({ kind: "email", email: "" });

  useAtomMount(signInCodeResendWait);

  if (step.kind === "code") {
    return (
      <SignInCodeForm
        email={step.email}
        redirectTo={redirectTo}
        forMcpClient={forMcpClient}
        onChangeEmail={() => {
          setStep({ kind: "email", email: step.email });
        }}
      />
    );
  }

  return (
    <AuthPage title={m.auth_sign_in_title()} description={m.auth_sign_in_description()}>
      {searchParams.get("expired") === "1" ? (
        <Notice>{m.auth_session_expired()}</Notice>
      ) : undefined}
      <SocialButtons redirectTo={redirectTo} />
      <SignInEmailForm
        email={step.email}
        forMcpClient={forMcpClient}
        onCodeSent={(email) => {
          setStep({ kind: "code", email });
        }}
      />
    </AuthPage>
  );
};
