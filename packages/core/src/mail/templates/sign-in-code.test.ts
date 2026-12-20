import { describe, expect, it } from "@effect/vitest";

import { signInCode } from "./sign-in-code.ts";

const data = { code: "048213", validMinutes: 10 };

describe("signInCode", () => {
  it("starts the subject with the code, so a notification shows it", () => {
    expect(signInCode(data).subject).toBe("048213 to Twój kod logowania do taxOS");
  });

  it("gives the code in the HTML part and in the text part", () => {
    const mail = signInCode(data);

    expect(mail.html).toContain(">048213</td>");
    expect(mail.text).toContain("Twój kod logowania do taxOS: 048213");
  });

  it("says how long the code works in both parts", () => {
    const mail = signInCode({ ...data, validMinutes: 15 });

    expect(mail.html).toContain("Kod jest ważny przez 15 min i działa tylko raz.");
    expect(mail.text).toContain("Kod jest ważny przez 15 min i działa tylko raz.");
  });

  it("tells a reader who did not ask for a code to ignore the mail", () => {
    const mail = signInCode(data);
    const ignore = "Jeśli to nie Ty logujesz się do taxOS, zignoruj tę wiadomość.";

    expect(mail.html).toContain(ignore);
    expect(mail.text).toContain(ignore);
  });

  it("is written in Polish for mail clients and screen readers", () => {
    expect(signInCode(data).html).toContain('<html lang="pl">');
  });
});
