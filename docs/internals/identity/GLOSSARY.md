# Identity

Who is calling. Identity owns the people who can sign in, how they prove who they are, and how long that proof lasts. Other contexts reference a User by id and learn the caller from Identity's middleware.

## Language

**User**:
A person who can sign in. Every other context refers to a User by id only.
_Avoid_: Account, member, customer, profile

**Sign-in**:
Proving to the system that you are a User, which starts a Session. A person signs in with a Sign-in code (Identity ADR 0003) or with Social sign-in. The first Sign-in with an email address nobody has used makes its owner a User; there is no separate sign-up.
_Avoid_: Login, log in, authenticate (as a noun), sign-up, register

**Sign-in code**:
A one-time code sent to an email address. Entering it proves the person reads that mailbox. It works once and for a short time, and asking for another makes the earlier one useless.
_Avoid_: OTP, PIN, password, verification code, magic link

**Social sign-in**:
Sign-in through GitHub or Google instead of a Sign-in code, offered only when the deployment configures that provider.
_Avoid_: OAuth login, SSO

**Session**:
The period during which the system accepts a signed-in User's requests without asking again. It ends at sign-out or when it expires.
_Avoid_: Token, cookie, login

**Current User**:
The User a request acts for, known only after Identity has checked the Session. A request without one is refused before any other context sees it.
_Avoid_: Viewer, me, principal

**MCP client**:
An AI assistant or tool that calls the MCP endpoint for a User, such as Claude or Cursor. It registers itself with Identity, and acts only for a User who gave it Consent.
_Avoid_: Agent, integration, connected app, OAuth client (outside the auth package)

**Consent**:
A User's permission for one MCP client to act for them. The User gives it once on the consent screen, after Sign-in; the MCP client then holds an access token bound to the MCP endpoint.
_Avoid_: Authorization, grant, approval
