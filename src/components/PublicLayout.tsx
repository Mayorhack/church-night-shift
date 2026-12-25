import { Suspense } from "react";
import { Link, Outlet } from "react-router-dom";
import { CalendarDays, User } from "lucide-react";
import { Loading } from "@/components/crew/bits";
import { NavShell } from "./NavShell";

const items = [
  { to: "/public/my-shifts", label: "My shifts", icon: User },
  { to: "/public/schedule", label: "Everyone", icon: CalendarDays },
];

export function PublicLayout() {
  return (
    <NavShell
      items={items}
      right={
        <Link
          to="/login"
          className="grid h-11 place-items-center rounded-full px-3 text-sm font-semibold text-white/80 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dawn"
        >
          Admin
        </Link>
      }
    >
      <Suspense fallback={<Loading />}>
        <Outlet />
      </Suspense>
    </NavShell>
  );
}
