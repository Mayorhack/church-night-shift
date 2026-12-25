import { NavLink } from "react-router-dom";
import { Moon, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

/** Top bar on every screen; the links move to a bottom bar on phones. */
export function NavShell({
  items,
  right,
  children,
}: Readonly<{ items: NavItem[]; right?: React.ReactNode; children: React.ReactNode }>) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 bg-night pt-[env(safe-area-inset-top)] text-white">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-4 px-4">
          <span className="flex items-center gap-2 font-black">
            <Moon className="h-5 w-5 fill-dawn text-dawn" aria-hidden />
            Night Shift
          </span>
          <nav className="ml-4 hidden gap-1 md:flex" aria-label="Main">
            {items.map(({ to, label }) => (
              <NavLink
                key={to}
                to={to}
                end={to === "/"}
                className={({ isActive }) =>
                  cn(
                    "rounded-full px-4 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dawn",
                    isActive ? "bg-white text-night" : "text-white/80 hover:text-white",
                  )
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">{right}</div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-5 md:pb-12 md:pt-8">
        {children}
      </main>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="flex">
          {items.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) =>
                cn(
                  "group flex h-16 flex-1 flex-col items-center justify-center gap-1 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  isActive ? "text-primary" : "text-muted-foreground",
                )
              }
            >
              <span className="rounded-full px-4 py-0.5 group-aria-[current=page]:bg-night-soft">
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              {label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
