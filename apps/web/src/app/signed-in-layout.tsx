import { RegistryProvider, useAtomValue } from "@effect/atom-react";
import { clientLayer } from "@ksiega/client-runtime/atom-runtime";
import { Atom } from "effect/reactivity";
import { Outlet } from "react-router";

import { useSessionExpiry } from "./session-expiry.ts";

const LOADED_DATA_KEPT_MS = 5 * 60 * 1000;

const SessionOutlet = () => {
  useSessionExpiry();

  return <Outlet />;
};

export const SignedInLayout = () => {
  const layer = useAtomValue(clientLayer);

  return (
    <RegistryProvider
      initialValues={[Atom.initialValue(clientLayer, layer)]}
      defaultIdleTTL={LOADED_DATA_KEPT_MS}
    >
      <SessionOutlet />
    </RegistryProvider>
  );
};
