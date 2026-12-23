import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { setAvatarForUser, signedAvatarUrl } from "@/lib/avatar-store";

export type Profile = {
  first_name: string;
  last_name: string;
  display_name: string;
  avatar_path: string | null;
};

const EMPTY: Profile = { first_name: "", last_name: "", display_name: "", avatar_path: null };

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/gif"];

export function useProfile() {
  const { user, ready } = useAuth();
  const [profile, setProfile] = useState<Profile>(EMPTY);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!ready) return;
    if (!user) { setProfile(EMPTY); setAvatarUrl(null); setLoading(false); return; }
    let active = true;
    (async () => {
      setLoading(true);
      const { data } = await supabase
        .from("profiles")
        .select("first_name,last_name,display_name,avatar_url")
        .eq("id", user.id)
        .maybeSingle();
      if (!active) return;
      const path = (data?.avatar_url as string | null) ?? null;
      setProfile({
        first_name: data?.first_name ?? "",
        last_name: data?.last_name ?? "",
        display_name: data?.display_name ?? "",
        avatar_path: path,
      });
      setLoading(false);
      if (path) {
        const signed = await signedAvatarUrl(path);
        if (!active) return;
        setAvatarUrl(signed);
        setAvatarForUser(user.id, signed);
      } else {
        setAvatarUrl(null);
        setAvatarForUser(user.id, null);
      }
    })().catch(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user, ready]);

  const save = useCallback(
    async (first: string, last: string) => {
      if (!user) return { error: "no-user" as const };
      const first_name = first.trim();
      const last_name = last.trim();
      const display_name = [first_name, last_name].filter(Boolean).join(" ") || user.email || "";
      setSaving(true);
      try {
        const { error } = await supabase
          .from("profiles")
          .upsert({ id: user.id, first_name, last_name, display_name }, { onConflict: "id" });
        setSaving(false);
        if (error) return { error: error.message };
        setProfile((p) => ({ ...p, first_name, last_name, display_name }));
        return { error: null };
      } catch (error) {
        return { error: error instanceof Error ? error.message : 'Unable to save profile' };
      } finally { setSaving(false); }
    },
    [user],
  );

  const uploadAvatar = useCallback(
    async (file: File) => {
      if (!user) return { error: "no-user" as const };
      if (!ALLOWED.includes(file.type)) return { error: "invalid-type" as const };
      if (file.size > MAX_AVATAR_BYTES) return { error: "too-large" as const };

      setUploading(true);
      try {
        const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
        const path = `${user.id}/avatar-${Date.now()}.${ext}`;

        const { error: upErr } = await supabase.storage
          .from("avatars")
          .upload(path, file, { upsert: true, contentType: file.type });
        if (upErr) { setUploading(false); return { error: upErr.message }; }

        const { error } = await supabase
          .from("profiles")
          .upsert({ id: user.id, avatar_url: path }, { onConflict: "id" });
        if (error) { setUploading(false); return { error: error.message }; }

        const old = profile.avatar_path;
        if (old && old !== path) await supabase.storage.from("avatars").remove([old]);

        const signed = await signedAvatarUrl(path);
        setProfile((p) => ({ ...p, avatar_path: path }));
        setAvatarUrl(signed);
        setAvatarForUser(user.id, signed);
        setUploading(false);
        return { error: null };
      } catch (error) {
        return { error: error instanceof Error ? error.message : 'Unable to upload avatar' };
      } finally { setUploading(false); }
    },
    [user, profile.avatar_path],
  );

  const removeAvatar = useCallback(async () => {
    if (!user) return { error: "no-user" as const };
    setUploading(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .upsert({ id: user.id, avatar_url: null }, { onConflict: "id" });
      if (error) { setUploading(false); return { error: error.message }; }
      if (profile.avatar_path) await supabase.storage.from("avatars").remove([profile.avatar_path]);
      setProfile((p) => ({ ...p, avatar_path: null }));
      setAvatarUrl(null);
      setAvatarForUser(user.id, null);
      setUploading(false);
      return { error: null };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Unable to remove avatar' };
    } finally { setUploading(false); }
  }, [user, profile.avatar_path]);

  const displayFirst = profile.display_name.includes("@")
    ? ""
    : profile.display_name.split(" ")[0] || "";
  const firstName = profile.first_name || displayFirst;

  return {
    profile,
    firstName,
    email: user?.email ?? "",
    avatarUrl,
    loading,
    saving,
    uploading,
    save,
    uploadAvatar,
    removeAvatar,
    signedIn: !!user,
    userId: user?.id ?? null,
  };
}
