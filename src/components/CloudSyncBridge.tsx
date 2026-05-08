import { useCloudSync } from "@/hooks/use-cloud-sync";

/** Mounts cloud sync. Render once inside I18nProvider. */
export function CloudSyncBridge() {
  useCloudSync();
  return null;
}
