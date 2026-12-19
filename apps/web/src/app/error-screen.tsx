import { Button } from "@ksiega/ui/components/button";

import { m } from "../paraglide/messages.js";

interface ErrorScreenProps {
  readonly title: string;
  readonly description: string;
  readonly reload?: boolean;
}

export const ErrorScreen = ({ title, description, reload = false }: ErrorScreenProps) => (
  <section className="mx-auto flex max-w-xl flex-col items-center gap-7 rounded-3xl bg-card px-6 py-12 text-center shadow-card sm:mt-10 sm:py-16">
    <div className="flex flex-col items-center gap-3.5">
      <h2 className="text-[34px] leading-[1.05] font-semibold tracking-tight text-balance sm:text-[44px]">
        {title}
        <span className="text-brand">.</span>
      </h2>
      <p className="max-w-[420px] text-base leading-relaxed text-pretty text-muted-foreground">
        {description}
      </p>
    </div>
    <div className="flex flex-wrap justify-center gap-3">
      {reload ? (
        <Button type="button" size="lg" onClick={() => globalThis.location.reload()}>
          {m.error_reload()}
        </Button>
      ) : undefined}
      <Button asChild size="lg" variant={reload ? "secondary" : "default"}>
        <a href="/">{m.nav_home()}</a>
      </Button>
    </div>
  </section>
);
