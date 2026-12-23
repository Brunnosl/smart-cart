import type { ReactNode } from "react";
import { CloudSyncContext, useCloudSyncEngine } from "@/hooks/use-cloud-sync";

/** Mounts cloud sync. Render once inside I18nProvider. */
export function CloudSyncBridge({ children }: { children: ReactNode }) {
  const state = useCloudSyncEngine();
  return <CloudSyncContext.Provider value={state}>{children}</CloudSyncContext.Provider>;
}
