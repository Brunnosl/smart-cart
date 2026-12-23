import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useT } from "@/lib/i18n";

export function OfflineBanner() {
  const online = useOnlineStatus();
  const { t } = useT();
  if (online) return null;
  return (
    <div className="animate-item-enter mb-3 flex items-center gap-2 px-3 py-2 rounded-xl bg-warning/15 border border-warning/30 text-warning-foreground/90">
      <WifiOff className="w-4 h-4 text-warning shrink-0" />
      <p className="text-xs leading-tight">{t("offline.msg")}</p>
    </div>
  );
}
