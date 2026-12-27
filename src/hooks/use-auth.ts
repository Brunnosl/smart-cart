import { createContext, createElement, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { isAuthError, type AuthError, type Session, type User } from "@supabase/supabase-js";
import { useRouterState } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { isNativeApp } from "@/lib/native";

type AuthState = {
  session: Session | null;
  user: User | null;
  ready: boolean;
  verificationError: boolean;
};

type AuthContextValue = AuthState & {
  retry: () => void;
  signOut: () => ReturnType<typeof supabase.auth.signOut>;
  recoveryPending: boolean;
  recoveryVerified: boolean;
  recoveryReady: boolean;
  finishRecovery: () => void;
  confirmationVerified: boolean;
  confirmationError: boolean;
  nativeError: boolean;
  nativeAttempt: number;
  retryNativeInitialization: () => void;
  beginNativeCallback: () => number;
  endNativeCallback: (id: number) => void;
  failNativeCallback: () => void;
  beginNativeInitialization: () => number;
  endNativeInitialization: (id: number, success: boolean) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);
const loadingState: AuthState = { session: null, user: null, ready: false, verificationError: false };

function invalidSession(error: AuthError) {
  return error.status === 401 || error.status === 403 || Boolean(error.code && [
    "bad_jwt", "session_not_found", "session_expired", "refresh_token_not_found",
    "refresh_token_already_used", "user_not_found",
  ].includes(error.code));
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(loadingState);
  const [attempt, setAttempt] = useState(0);
  const verified = useRef<AuthState | null>(null);
  // Deliberately memory-only: a stored flag or an ordinary session cannot
  // establish that a recovery link was successfully redeemed.
  const [recovery, setRecovery] = useState<{ userId: string; token: string } | null>(null);
  const recoveryRef = useRef(recovery);
  const pathname = useRouterState({ select: router => router.location.pathname });
  const [confirmation] = useState(() => {
    if (typeof window === "undefined" || window.location.pathname !== "/auth/confirm") {
      return { candidate: false, error: false };
    }
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search);
    return {
      candidate: Boolean(hash.get("access_token") || query.get("code")),
      error: Boolean(hash.get("error") || hash.get("error_code") || query.get("error") || query.get("error_code")),
    };
  });
  const [confirmationToken, setConfirmationToken] = useState<string | null>(null);
  const [nativeInitializing, setNativeInitializing] = useState(isNativeApp);
  const [nativeError, setNativeError] = useState(false);
  const [nativeAttempt, setNativeAttempt] = useState(0);
  const nativeGeneration = useRef(0);
  const callbackSequence = useRef(0);
  const nativeCallbacks = useRef(new Set<number>());
  const [nativeProcessing, setNativeProcessing] = useState(false);
  const beginNativeCallback = useCallback(() => {
    const id = ++callbackSequence.current;
    nativeCallbacks.current.add(id);
    setNativeProcessing(true);
    return id;
  }, []);
  const endNativeCallback = useCallback((id: number) => {
    nativeCallbacks.current.delete(id);
    setNativeProcessing(nativeCallbacks.current.size > 0);
  }, []);
  const failNativeCallback = useCallback(() => setNativeError(true), []);
  const beginNativeInitialization = useCallback(() => {
    const id = ++nativeGeneration.current;
    setNativeInitializing(true);
    setNativeError(false);
    return id;
  }, []);
  const endNativeInitialization = useCallback((id: number, success: boolean) => {
    if (nativeGeneration.current !== id) return;
    if (!success) setNativeError(true);
    setNativeInitializing(false);
  }, []);
  const retryNativeInitialization = useCallback(() => {
    setNativeInitializing(true);
    setNativeError(false);
    setNativeAttempt(value => value + 1);
  }, []);
  const suspendOwner = Boolean(recovery) || pathname === "/auth/reset" || nativeInitializing || nativeProcessing || nativeError;

  useEffect(() => {
    let active = true;
    let generation = 0;
    let receivedEvent = false;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;

    function updateSession(session: Session | null) {
      const current = ++generation;
      clearTimeout(expiryTimer);
      if (!session) {
        verified.current = null;
        setState({ session: null, user: null, ready: true, verificationError: false });
        return;
      }
      const previous = verified.current;
      const previousExpiry = previous?.session?.expires_at;
      if (previous?.user?.id === session.user.id && previousExpiry && previousExpiry * 1000 > Date.now()) {
        setState(previous);
        expiryTimer = setTimeout(() => {
          if (active && current === generation) {
            verified.current = null;
            setState(loadingState);
          }
        }, Math.min(previousExpiry * 1000 - Date.now() + 1, 2147483647));
      } else {
        verified.current = null;
        setState(loadingState);
      }
      // Avoid awaiting Supabase calls inside onAuthStateChange's internal lock.
      queueMicrotask(() => {
        void supabase.auth.getUser(session.access_token).then(({ data, error }) => {
          if (!active || current !== generation) return;
          if (error || !data.user || data.user.id !== session.user.id) {
            verified.current = null;
            const invalid = !error || invalidSession(error);
            setState({ session: null, user: null, ready: true, verificationError: !invalid });
            return;
          }
          const expiresAt = session.expires_at;
          if (!expiresAt || !Number.isFinite(expiresAt) || expiresAt * 1000 <= Date.now()) {
            verified.current = null;
            setState({ session: null, user: null, ready: true, verificationError: false });
            return;
          }
          clearTimeout(expiryTimer);
          verified.current = { session, user: data.user, ready: true, verificationError: false };
          setState(verified.current);
          expiryTimer = setTimeout(() => {
            if (!active || current !== generation) return;
            verified.current = null;
            setState(loadingState);
            void supabase.auth.getSession().then(({ data: next, error: refreshError }) => {
              if (!active || current !== generation) return;
              if (refreshError) {
                const invalid = invalidSession(refreshError);
                setState({ session: null, user: null, ready: true, verificationError: !invalid });
              } else {
                updateSession(next.session);
              }
            }).catch((error: unknown) => {
              if (active && current === generation) {
                verified.current = null;
                setState({ session: null, user: null, ready: true, verificationError: !(isAuthError(error) && invalidSession(error)) });
              }
            });
          }, Math.min(expiresAt * 1000 - Date.now() + 1, 2147483647));
        }).catch((error: unknown) => {
          if (active && current === generation) {
            verified.current = null;
            setState({ session: null, user: null, ready: true, verificationError: !(isAuthError(error) && invalidSession(error)) });
          }
        });
      });
    }

    setState(loadingState);
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "INITIAL_SESSION" && !session) return;
      receivedEvent = true;
      if (event === "SIGNED_IN" && session && confirmation.candidate && !confirmation.error) {
        setConfirmationToken(session.access_token);
      }
      if (event === "PASSWORD_RECOVERY" && session) {
        recoveryRef.current = { userId: session.user.id, token: session.access_token };
        setRecovery(recoveryRef.current);
        // Never reuse a previous verification of a different access token.
        verified.current = null;
      } else if (event === "SIGNED_OUT" || event === "SIGNED_IN" ||
        (session && recoveryRef.current && session.user.id !== recoveryRef.current.userId)) {
        recoveryRef.current = null;
        setRecovery(null);
      } else if (event === "TOKEN_REFRESHED" && session && recoveryRef.current) {
        recoveryRef.current = { userId: session.user.id, token: session.access_token };
        setRecovery(recoveryRef.current);
      }
      updateSession(session);
    });
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active || receivedEvent) return;
      if (error) {
        setState({ session: null, user: null, ready: true, verificationError: !invalidSession(error) });
      } else {
        updateSession(data.session);
      }
    }).catch((error: unknown) => {
      if (active && !receivedEvent) {
        setState({ session: null, user: null, ready: true, verificationError: !(isAuthError(error) && invalidSession(error)) });
      }
    });
    return () => {
      active = false;
      generation += 1;
      verified.current = null;
      clearTimeout(expiryTimer);
      subscription.unsubscribe();
    };
  }, [attempt, confirmation]);

  return createElement(AuthContext.Provider, {
    value: {
      ...state,
      // Do not expose a recovery session to the owner guard or cloud sync.
      ready: suspendOwner ? false : state.ready,
      user: suspendOwner ? null : state.user,
      recoveryPending: Boolean(recovery),
      recoveryReady: state.ready && !nativeInitializing && !nativeProcessing && !nativeError,
      confirmationVerified: Boolean(confirmationToken && state.ready && state.user &&
        state.session?.access_token === confirmationToken && !state.verificationError),
      confirmationError: confirmation.error,
      recoveryVerified: Boolean(recovery && state.ready && !state.verificationError &&
        state.user?.id === recovery.userId && state.session?.access_token === recovery.token &&
        state.session.expires_at && state.session.expires_at * 1000 > Date.now()),
      finishRecovery: () => { recoveryRef.current = null; setRecovery(null); },
      beginNativeCallback,
      endNativeCallback,
      failNativeCallback,
      beginNativeInitialization,
      endNativeInitialization,
      nativeError,
      nativeAttempt,
      retryNativeInitialization,
      retry: () => setAttempt(value => value + 1),
      signOut: () => supabase.auth.signOut(),
    },
  }, children);
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth requer AuthProvider.");
  return value;
}
