import { useCallback } from "react";
import { isNativeApp } from "@/lib/native";

export function useHapticFeedback() {
  const vibrate = useCallback((pattern: number | number[] = 10) => {
    if (isNativeApp()) {
      void import("@capacitor/haptics").then(({ Haptics, ImpactStyle }) =>
        Haptics.impact({ style: typeof pattern === "number" && pattern >= 25 ? ImpactStyle.Medium : ImpactStyle.Light })
      ).catch(() => {});
      return;
    }
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate(pattern);
    }
  }, []);

  return { vibrate };
}
