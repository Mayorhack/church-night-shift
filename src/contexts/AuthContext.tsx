import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { api, IS_DEMO } from "@/lib/crew/api";

interface AuthContextValue {
  email: string | null;
  signedIn: boolean;
  loading: boolean;
  /** Decided by the database (crew_admins), which also enforces it. */
  isAdmin: boolean;
}

const AuthContext = createContext<AuthContextValue>({
  email: null,
  signedIn: false,
  loading: true,
  isAdmin: false,
});

export function AuthProvider({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(IS_DEMO);
  /** Which user the admin answer belongs to; null while unknown. */
  const [admin, setAdmin] = useState<{ userId: string; isAdmin: boolean } | null>(null);
  const userId = session?.user.id;

  useEffect(() => {
    if (IS_DEMO) return;
    supabase.auth
      .getSession()
      .then(({ data }) => setSession(data.session))
      .finally(() => setReady(true));
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!userId) return;
    let stale = false;
    api
      .isAdmin()
      .catch((e) => {
        console.error(e);
        return false;
      })
      .then((isAdmin) => {
        if (!stale) setAdmin({ userId, isAdmin });
      });
    return () => {
      stale = true;
    };
  }, [userId]);

  const value = useMemo<AuthContextValue>(() => {
    if (IS_DEMO)
      return { email: "Demo", signedIn: true, loading: false, isAdmin: true };
    const known = admin !== null && admin.userId === userId;
    return {
      email: session?.user.email ?? null,
      signedIn: !!session,
      loading: !ready || (!!session && !known),
      isAdmin: known && admin.isAdmin,
    };
  }, [session, ready, admin, userId]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
