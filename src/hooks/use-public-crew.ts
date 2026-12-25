import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/crew/api";
import { assignDuties } from "@/lib/crew/duties";
import { defaultYear, todayIso } from "@/lib/crew/format";

const NAME_KEY = "my-crew-id";

/** Everything the no-login pages show, plus the name remembered on this phone. */
export function usePublicCrew() {
  const query = useQuery({
    queryKey: ["public-crew"],
    queryFn: async () => {
      const [team, years] = await Promise.all([api.loadPublicTeam(), api.loadYears()]);
      const year = defaultYear(years);
      const wanted = years.includes(year) ? [year] : [];
      // From December, next year's plan is worth seeing too.
      if (new Date().getMonth() === 11 && years.includes(year + 1)) wanted.push(year + 1);
      const plans = await Promise.all(wanted.map((y) => api.loadPlan(y, true)));
      return {
        ...team,
        // Same gaps filled the same way as on the admin pages.
        services: plans.flatMap((p) =>
          p ? assignDuties(p.services, team.units, todayIso()) : [],
        ),
      };
    },
  });
  const [myId, setId] = useState(() => localStorage.getItem(NAME_KEY) ?? "");
  const names = useMemo(
    () => new Map((query.data?.members ?? []).map((m) => [m.id, m])),
    [query.data],
  );
  return {
    ...query,
    names,
    today: todayIso(),
    myId: names.has(myId) ? myId : "",
    setMyId: (id: string) => {
      setId(id);
      if (id) localStorage.setItem(NAME_KEY, id);
      else localStorage.removeItem(NAME_KEY);
    },
  };
}
