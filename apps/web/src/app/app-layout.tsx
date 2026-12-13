import { Button } from "@ksiega/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@ksiega/ui/components/dropdown-menu";
import {
  BookOpenTextIcon,
  CloudDownloadIcon,
  CodeXmlIcon,
  FileCode2Icon,
  LandmarkIcon,
  LayoutGridIcon,
  LogOutIcon,
  UserRoundCogIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Link, NavLink, Outlet, useNavigate, useSearchParams } from "react-router";

import { authClient } from "../features/auth/index.ts";
import { m } from "../paraglide/messages.js";
import { REPOSITORY_URL } from "../shared/brand/links.ts";
import { Logo } from "../shared/brand/logo.tsx";

const NAV_ITEMS: ReadonlyArray<{
  readonly to: string;
  readonly icon: LucideIcon;
  readonly label: () => string;
}> = [
  { to: "/pulpit", icon: LayoutGridIcon, label: () => m.nav_dashboard() },
  { to: "/ewidencja", icon: BookOpenTextIcon, label: () => m.nav_ledger() },
  { to: "/podatki", icon: LandmarkIcon, label: () => m.nav_taxes() },
  { to: "/ksef", icon: CloudDownloadIcon, label: () => m.nav_ksef() },
  { to: "/jpk", icon: FileCode2Icon, label: () => m.nav_jpk() },
  { to: "/profil", icon: UserRoundCogIcon, label: () => m.nav_profile() },
];

const initialsOf = (name: string): string => {
  const letters = name
    .trim()
    .split(/\s+/u)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

  return letters === "" ? "?" : letters;
};

const SectionNav = () => {
  const [searchParams] = useSearchParams();
  const year = searchParams.get("rok");
  const yearQuery = year === null ? "" : `?rok=${encodeURIComponent(year)}`;

  return (
    <nav
      aria-label={m.nav_sections()}
      className="order-last -mx-4 flex w-[calc(100%+2rem)] items-center gap-1.5 overflow-x-auto px-4 pb-1 sm:-mx-8 sm:w-[calc(100%+4rem)] sm:px-8 xl:order-none xl:mx-0 xl:w-auto xl:overflow-visible xl:p-0"
    >
      {NAV_ITEMS.map(({ to, icon: Icon, label }) => (
        <NavLink
          key={to}
          to={`${to}${yearQuery}`}
          className={({ isActive }) =>
            `inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 ${
              isActive
                ? "bg-primary font-semibold text-primary-foreground"
                : "bg-card font-medium text-foreground/75 hover:text-foreground"
            }`
          }
        >
          <Icon aria-hidden="true" className="size-4" />
          {label()}
        </NavLink>
      ))}
    </nav>
  );
};

const UserMenu = ({ name, email }: { readonly name: string; readonly email: string }) => {
  const navigate = useNavigate();

  const signOut = async () => {
    await authClient.signOut();
    await navigate("/sign-in");
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={m.nav_account()}
        className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full bg-brand text-sm font-semibold text-brand-foreground transition-shadow outline-none hover:ring-4 hover:ring-brand/20 focus-visible:ring-4 focus-visible:ring-ring/40"
      >
        {initialsOf(name)}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>
          <div className="truncate text-sm font-semibold">{name}</div>
          <div className="truncate text-xs text-muted-foreground">{email}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <a href={REPOSITORY_URL}>
            <CodeXmlIcon aria-hidden="true" />
            {m.nav_github()}
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void signOut()}>
          <LogOutIcon aria-hidden="true" />
          {m.nav_sign_out()}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export const AppLayout = () => {
  const session = authClient.useSession();
  const user = session.data?.user;

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-[1360px] flex-col gap-8 px-4 py-5 sm:px-8 sm:py-7 print:max-w-none print:p-0">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-4 print:hidden">
        <h1>
          <Link
            to="/"
            className="inline-flex rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
          >
            <Logo />
          </Link>
        </h1>
        {user === undefined ? undefined : <SectionNav />}
        {user === undefined ? (
          <div className="flex items-center gap-4">
            <a
              href={REPOSITORY_URL}
              className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {m.nav_github()}
            </a>
            <Button asChild variant="outline">
              <Link to="/sign-in">{m.nav_sign_in()}</Link>
            </Button>
          </div>
        ) : (
          <UserMenu name={user.name} email={user.email} />
        )}
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  );
};
