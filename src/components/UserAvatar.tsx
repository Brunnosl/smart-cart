import { useEffect, useState } from "react";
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

  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  // Ao trocar de imagem, volta ao placeholder até a nova carregar
  useEffect(() => {
    setLoaded(false);
    setFailed(false);
  }, [src]);

  const showImage = !!src && !failed;

  return (
    <span
      className={`relative shrink-0 rounded-full overflow-hidden flex items-center justify-center bg-primary/10 text-primary font-semibold ${className}`}
    >
      {/* Placeholder: inicial + shimmer enquanto a foto carrega */}
      {(!showImage || !loaded) && (
        <>
          <span aria-hidden="true">{initial}</span>
          {showImage && (
            <span
              aria-hidden="true"
              className="absolute inset-0 animate-pulse bg-primary/10"
            />
          )}
        </>
      )}

      {showImage && (
        <img
          src={src}
          alt={alt ?? name ?? ""}
          loading="lazy"
          decoding="async"
          fetchPriority="low"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </span>
  );
}
