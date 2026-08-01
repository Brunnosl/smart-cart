import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

export type Profile = {
  first_name: string;
  last_name: string;
  display_name: string;
};

const EMPTY: Profile = { first_name: "", last_name: "", display_name: "" };

export function useProfile() {
  const { user, ready } = useAuth();
  const [profile, setProfile] = useState<Profile>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!ready) return;
    if (!user) { setProfile(EMPTY); setLoading(false); return; }
    let active = true;
    (async () => {
      setLoading(true);
      const { data } = await supabase
        .from("profiles")
        .select("first_name,last_name,display_name")
        .eq("id", user.id)
        .maybeSingle();
      if (!active) return;
      setProfile({
        first_name: data?.first_name ?? "",
        last_name: data?.last_name ?? "",
        display_name: data?.display_name ?? "",
      });
      setLoading(false);
    })();
    return () => { active = false; };
  }, [user?.id, ready]);

  const save = useCallback(
    async (first: string, last: string) => {
      if (!user) return { error: "no-user" as const };
      const first_name = first.trim();
      const last_name = last.trim();
      const display_name = [first_name, last_name].filter(Boolean).join(" ") || user.email || "";
      setSaving(true);
      const { error } = await supabase
        .from("profiles")
        .upsert({ id: user.id, first_name, last_name, display_name }, { onConflict: "id" });
      setSaving(false);
      if (error) return { error: error.message };
      setProfile({ first_name, last_name, display_name });
      return { error: null };
    },
    [user?.id, user?.email],
  );

  const firstName = profile.first_name || profile.display_name.split(" ")[0] || "";

  return { profile, firstName, loading, saving, save, signedIn: !!user };
}
