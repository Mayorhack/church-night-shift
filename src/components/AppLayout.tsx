import { Suspense } from "react";
import { Navigate, Outlet } from "react-router-dom";
import { CalendarDays, House, LogOut, Scale, SlidersHorizontal, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, Loading } from "@/components/crew/bits";
import { CrewProvider, useCrew } from "@/contexts/CrewContext";
import { useAuth } from "@/contexts/AuthContext";
import { IS_DEMO } from "@/lib/crew/api";
import { supabase } from "@/lib/supabase";
import { NavShell } from "./NavShell";

const items = [
  { to: "/", label: "Home", icon: House },
  { to: "/schedule", label: "Schedule", icon: CalendarDays },
  { to: "/team", label: "Team", icon: Users },
  { to: "/balance", label: "Balance", icon: Scale },
  { to: "/units", label: "Units", icon: SlidersHorizontal },
];

export function AppLayout() {
  const { signedIn, loading } = useAuth();
  if (loading) return <Loading />;
  if (!signedIn) return <Navigate to="/login" replace />;
  return (
    <CrewProvider>
      <Shell />
    </CrewProvider>
  );
}

function Shell() {
  const { isAdmin, email } = useAuth();
  const { year, years, setYear, loading, error, refresh } = useCrew();
  return (
    <NavShell
      items={items}
      right={
        <>
          <select
            aria-label="Year"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="h-11 rounded-full border border-white/30 bg-night px-3 text-base font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dawn"
          >
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
          {!IS_DEMO && (
            <Button
              variant="ghost"
              size="icon"
              className="h-11 w-11 hover:bg-white/10 hover:text-white"
              aria-label={`Sign out ${email ?? ""}`}
              onClick={() => supabase.auth.signOut()}
            >
              <LogOut className="h-5 w-5" />
            </Button>
          )}
        </>
      }
    >
      {IS_DEMO && (
        <p className="mb-4 rounded-xl bg-dawn-soft px-4 py-2.5 text-sm font-semibold text-dawn-strong">
          Demo with a made-up team. Nothing here touches your real schedule.
        </p>
      )}
      {!isAdmin && (
        <p className="mb-4 rounded-xl bg-secondary px-4 py-2.5 text-sm">
          You can look around, but only admins can make changes.
        </p>
      )}
      {error ? (
        <Empty title="The schedule could not be loaded">
          <p>Check your connection and try again.</p>
          <Button className="mt-4 h-11" onClick={() => refresh()}>
            Try again
          </Button>
        </Empty>
      ) : loading ? (
        <Loading />
      ) : (
        <Suspense fallback={<Loading />}>
          <Outlet />
        </Suspense>
      )}
    </NavShell>
  );
}
