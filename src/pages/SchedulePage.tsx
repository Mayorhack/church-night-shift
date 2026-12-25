import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Download, RotateCcw, Shuffle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Chips, Empty, PageTitle } from "@/components/crew/bits";
import { StartOverPanel } from "@/components/crew/PlanYearForm";
import { ServiceList } from "@/components/crew/ServiceList";
import { ServicePanel } from "@/components/crew/ServicePanel";
import { useAuth } from "@/contexts/AuthContext";
import { useCrew } from "@/contexts/CrewContext";
import { downloadPlanPdf } from "@/lib/crew/export";
import { findProblems } from "@/lib/crew/planner";

export default function SchedulePage() {
  const { services, units, members, memberById, today, year, propose } = useCrew();
  const { isAdmin } = useAuth();
  const [unitId, setUnitId] = useState("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [startOver, setStartOver] = useState(false);
  const problemIds = useMemo(
    () => new Set(findProblems(services, units, members, today).map((p) => p.service.id)),
    [services, units, members, today],
  );

  if (services.length === 0) {
    return (
      <div className="space-y-5">
        <PageTitle title={`Schedule ${year}`} />
        <Empty title={`${year} has not been planned yet`}>
          {isAdmin && (
            <Button asChild className="mt-2 h-11">
              <Link to="/">Plan {year}</Link>
            </Button>
          )}
        </Empty>
      </div>
    );
  }

  const pdf = () =>
    downloadPlanPdf(year, services, units, memberById).catch((e) => {
      console.error(e);
      toast.error("The PDF could not be created.");
    });

  return (
    <div className="space-y-4">
      <PageTitle
        title={`Schedule ${year}`}
        action={
          <Button variant="outline" className="h-11" onClick={pdf}>
            <Download className="h-4 w-4" />
            PDF
          </Button>
        }
      />
      {isAdmin && (
        <div className="grid grid-cols-2 gap-3 sm:flex">
          <Button
            className="h-12"
            onClick={() =>
              propose({
                title: "Reroute the year",
                unchangedMessage: "Everything is already in place. Nobody needs to move.",
              })
            }
          >
            <Shuffle className="h-4 w-4" />
            Reroute
          </Button>
          <Button variant="outline" className="h-12" onClick={() => setStartOver(true)}>
            <RotateCcw className="h-4 w-4" />
            Plan again
          </Button>
        </div>
      )}
      {units.filter((u) => u.active).length > 1 && (
        <Chips
          label="Unit"
          value={unitId}
          onChange={setUnitId}
          options={[
            { value: "all", label: "All units" },
            ...units.filter((u) => u.active).map((u) => ({ value: u.id, label: u.label })),
          ]}
        />
      )}
      <ServiceList
        services={services}
        today={today}
        units={units}
        names={memberById}
        unitFilter={unitId}
        problemIds={problemIds}
        onOpen={setOpenId}
      />
      <ServicePanel serviceId={openId} onClose={() => setOpenId(null)} />
      <StartOverPanel open={startOver} onClose={() => setStartOver(false)} />
    </div>
  );
}
