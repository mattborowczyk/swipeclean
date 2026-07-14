// App-boot gate state per PLAN.md T4 brief point 1 ("Root gate: on launch
// open the DB (run migrations) and check permission state. If onboarding
// not completed (settings key) or access != full -> route to /onboarding.
// ... minimal loading state while booting.").
//
// Small context provider (not zustand — this is boot/permission state, not
// deck session state, and it needs to be readable/refreshable from
// app/onboarding.tsx too) so app/_layout.tsx's redirect effect and the
// onboarding screen share one source of truth: after the user grants
// access / finishes onboarding, onboarding calls `refresh()` so the layout's
// gate re-evaluates immediately instead of bouncing back to /onboarding with
// stale state.
//
// Also re-checks on app foreground (AppState -> "active"): granting access
// via the Settings deep-link happens in a different app, so this is what
// notices the user coming back with Full Access now granted.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { AppState } from "react-native";

import { getDb } from "@/db";
import { getOnboarded } from "@/db/settings";
import { type MediaAccessLevel, getAccessLevel } from "@/media";

interface AppBootState {
  status: "loading" | "ready";
  access: MediaAccessLevel;
  onboarded: boolean;
}

interface AppBootContextValue extends AppBootState {
  /** Re-runs the DB-open + permission + onboarded checks. */
  refresh: () => Promise<void>;
}

const AppBootContext = createContext<AppBootContextValue | null>(null);

const INITIAL_STATE: AppBootState = {
  status: "loading",
  access: "undetermined",
  onboarded: false,
};

export function AppBootProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppBootState>(INITIAL_STATE);

  const refresh = useCallback(async () => {
    await getDb(); // opens + runs migrations; safe to call repeatedly (singleton).
    const [access, onboarded] = await Promise.all([getAccessLevel(), getOnboarded()]);
    setState({ status: "ready", access, onboarded });
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  const value = useMemo<AppBootContextValue>(() => ({ ...state, refresh }), [state, refresh]);

  return <AppBootContext.Provider value={value}>{children}</AppBootContext.Provider>;
}

export function useAppBoot(): AppBootContextValue {
  const ctx = useContext(AppBootContext);
  if (!ctx) throw new Error("useAppBoot must be used within an AppBootProvider");
  return ctx;
}
