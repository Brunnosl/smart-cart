import { useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    let receivedEvent = false;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, s) => {
      if (!active) return;
      receivedEvent = true;
      setSession(s);
      setUser(s?.user ?? null);
      setReady(true);
    });
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      if (!receivedEvent) {
        setSession(data.session);
        setUser(data.session?.user ?? null);
      }
      setReady(true);
    }).catch(() => {
      if (active) setReady(true);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  return {
    session,
    user,
    ready,
    signOut: () => supabase.auth.signOut(),
  };
}
