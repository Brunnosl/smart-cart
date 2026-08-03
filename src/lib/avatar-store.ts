import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

const SIGNED_TTL = 60 * 60 * 24 * 7; // 7 dias

const cache = new Map<string, string | null>();
const pending = new Set<string>();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export async function signedAvatarUrl(path: string) {
  const { data } = await supabase.storage.from("avatars").createSignedUrl(path, SIGNED_TTL);
  return data?.signedUrl ?? null;
}

export function setAvatarForUser(uid: string, url: string | null) {
  cache.set(uid, url);
  emit();
}

export async function preloadAvatars(uids: (string | null | undefined)[]) {
  const need = uids.filter(
    (u): u is string => !!u && !cache.has(u) && !pending.has(u),
  );
  if (!need.length) return;
  need.forEach((u) => pending.add(u));

  const { data } = await supabase.from("profiles").select("id,avatar_url").in("id", need);
  const rows = (data ?? []) as { id: string; avatar_url: string | null }[];

  await Promise.all(
    rows.map(async (r) => {
      cache.set(r.id, r.avatar_url ? await signedAvatarUrl(r.avatar_url) : null);
    }),
  );

  need.forEach((u) => {
    if (!cache.has(u)) cache.set(u, null);
    pending.delete(u);
  });
  emit();
}

export function useUserAvatar(uid?: string | null) {
  const [, force] = useState(0);

  useEffect(() => {
    const l = () => force((v) => v + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);

  useEffect(() => {
    if (uid) void preloadAvatars([uid]);
  }, [uid]);

  return uid ? cache.get(uid) ?? null : null;
}
