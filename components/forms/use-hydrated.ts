import { useSyncExternalStore } from "react";

const never = () => () => {};
/**
 * False until the page's scripts run. Forms stay inert until then: what is
 * typed earlier would be lost or mixed with the saved value.
 */
export const useHydrated = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
