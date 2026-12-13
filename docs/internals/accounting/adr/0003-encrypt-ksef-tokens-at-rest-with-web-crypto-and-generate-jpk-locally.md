# Encrypt KSeF tokens at rest with Web Crypto and generate JPK_EWP(4) locally

**Status:** accepted, 2026-12-13.

KSeF 2.0 requires annual rotation of KSeF authorization tokens from 2027 onward, and a taxpayer may test against `test` or `demo` before connecting `prod`. Putting the KSeF token only in deployment secrets forces a secret update and redeploy on every rotation or environment switch. Meanwhile, JPK_EWP(4) is submitted once per year (or on tax-office request); implementing the full MF JPK gateway protocol (ZIP compression, AES-256, MF RSA key wrapping, XML metadata, and qualified/ePUAP signing) duplicates what the free Klient JPK WEB already provides.

We store the User's KSeF Connection in Postgres with the KSeF token encrypted at rest using AES-256-GCM via standard Web Crypto (`crypto.subtle`) keyed by a deployment secret. The KSeF 2.0 adapter also uses Web Crypto (`RSA-OAEP` with `SHA-256` over SPKI extracted from the MF X.509 certificate) so it runs identically on Cloudflare Workers and Node without native crypto dependencies. JPK_EWP(4) exports produce a UTF-8 XML file validated locally against the official `Schemat_JPK_EWP(4)_v1-0.xsd` for manual upload and signing in Klient JPK WEB.

## Consequences

- Token rotation and switching between KSeF `test`, `demo`, and `prod` happen directly in the web app without redeploying the Worker.
- The deployment needs one symmetric secret key (`KSEF_ENCRYPTION_KEY`, 32-byte base64) to store or read KSeF tokens; without it, the rest of the accounting app continues to work while KSeF operations fail with a clear configuration error.
- Exporting JPK_EWP(4) stays pure, deterministic, and verifiable offline against the vendored MF XSD schemas.

## Considered options

- **Store KSeF token only in environment variables:** rejected because switching environments or rotating tokens yearly requires Worker redeployment and cannot serve more than one user.
- **Direct JPK gateway submission:** rejected because once-a-year submission via Klient JPK WEB avoids maintaining MF gateway cryptography and qualified signature flows.
