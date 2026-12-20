import type { MailMessage } from "../mailer.ts";

export interface SignInCodeData {
  readonly code: string;
  readonly validMinutes: number;
}

const FONT = "Helvetica, Arial, sans-serif";

const CODE_FONT = "'SFMono-Regular', Menlo, Consolas, 'Liberation Mono', monospace";

export const signInCode = (data: SignInCodeData): Omit<MailMessage, "to"> => {
  const headline = "Twój kod logowania";
  const instruction = "Wpisz ten kod na stronie logowania taxOS:";
  const validity = `Kod jest ważny przez ${String(data.validMinutes)} min i działa tylko raz.`;

  const finePrint =
    "Jeśli to nie Ty logujesz się do taxOS, zignoruj tę wiadomość. Nikomu nie podawaj tego kodu.";

  return {
    subject: `${data.code} to Twój kod logowania do taxOS`,
    html: `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${headline}</title>
</head>
<body style="margin:0;padding:0;background:#ffffff;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${validity}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;">
<tr><td align="center" style="padding:48px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
<tr><td style="font-family:${FONT};font-size:22px;line-height:26px;font-weight:700;color:#141414;padding:0 0 40px;">tax<span style="color:#f4660f;">OS</span></td></tr>
<tr><td style="font-family:${FONT};font-size:26px;line-height:32px;font-weight:700;color:#141414;padding:0 0 16px;">${headline}</td></tr>
<tr><td style="font-family:${FONT};font-size:15px;line-height:24px;color:#3a3a3a;padding:0 0 20px;">${instruction}</td></tr>
<tr><td style="padding:0 0 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="background:#f4f4f2;border-radius:12px;padding:16px 20px 16px 28px;font-family:${CODE_FONT};font-size:34px;line-height:40px;font-weight:700;letter-spacing:8px;color:#141414;">${data.code}</td>
</tr></table>
</td></tr>
<tr><td style="font-family:${FONT};font-size:15px;line-height:24px;color:#3a3a3a;padding:0 0 28px;">${validity}</td></tr>
<tr><td style="font-family:${FONT};font-size:12px;line-height:18px;color:#a3a3a3;">${finePrint}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`,
    text: [
      `Twój kod logowania do taxOS: ${data.code}`,
      "",
      `Wpisz go na stronie logowania. ${validity}`,
      "",
      finePrint,
    ].join("\n"),
  };
};
