import { m } from "../paraglide/messages.js";
import { Logo } from "../shared/brand/logo.tsx";
import { ErrorScreen } from "./error-screen.tsx";

export const AppErrorPage = ({ notFound = false }: { readonly notFound?: boolean }) => (
  <div className="mx-auto flex min-h-svh w-full max-w-[1360px] flex-col gap-8 px-4 py-5 sm:px-8 sm:py-7">
    <header>
      <h1>
        <a href="/" className="inline-flex">
          <Logo />
        </a>
      </h1>
    </header>
    <main className="flex-1">
      <ErrorScreen
        title={notFound ? m.not_found_title() : m.error_title()}
        description={notFound ? m.not_found_body() : m.error_body()}
        reload={!notFound}
      />
    </main>
  </div>
);
