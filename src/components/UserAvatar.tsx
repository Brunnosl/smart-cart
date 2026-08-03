import { useUserAvatar } from "@/lib/avatar-store";

type Props = {
  uid?: string | null;
  /** Nome usado para a inicial de fallback */
  name?: string | null;
  /** URL direta (usado para o próprio usuário, sem depender do cache) */
  url?: string | null;
  className?: string;
  alt?: string;
};

export function UserAvatar({ uid, name, url, className = "w-8 h-8 text-xs", alt }: Props) {
  const cached = useUserAvatar(url ? null : uid);
  const src = url ?? cached;
  const initial = (name || "?").trim().slice(0, 1).toUpperCase();

  return (
    <span
      className={`shrink-0 rounded-full overflow-hidden flex items-center justify-center bg-primary/10 text-primary font-semibold ${className}`}
    >
      {src ? (
        <img src={src} alt={alt ?? name ?? ""} className="w-full h-full object-cover" loading="lazy" />
      ) : (
        <span aria-hidden="true">{initial}</span>
      )}
    </span>
  );
}
