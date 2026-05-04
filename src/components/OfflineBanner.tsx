import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "@/hooks/use-online-status";

export function OfflineBanner() {
  const online = useOnlineStatus();
  if (online) return null;
  return (
    <div className="animate-item-enter mb-3 flex items-center gap-2 px-3 py-2 rounded-xl bg-warning/15 border border-warning/30 text-warning-foreground/90">
      <WifiOff className="w-4 h-4 text-warning shrink-0" />
      <p className="text-xs leading-tight">
        Você está offline. Sua lista continua salva e funcional — alterações ficam no aparelho.
      </p>
    </div>
  );
}
