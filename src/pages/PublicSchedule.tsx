import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Chips, Empty, Loading, PageTitle } from "@/components/crew/bits";
import { ServiceList } from "@/components/crew/ServiceList";
import { ShiftGuide } from "@/components/crew/ShiftGuide";
import { usePublicCrew } from "@/hooks/use-public-crew";

export default function PublicSchedule() {
  const { data, isPending, isError, refetch, names, today, myId } = usePublicCrew();
  const [unitId, setUnitId] = useState("all");
  if (isPending) return <Loading />;
  if (isError)
    return (
      <Empty title="The schedule could not be loaded">
        <Button className="mt-2 h-11" onClick={() => refetch()}>Try again</Button>
      </Empty>
    );
  if (data.services.length === 0)
    return <Empty title="No schedule yet">Check back soon.</Empty>;

  return (
    <div className="space-y-4">
      <PageTitle title="Everyone's shifts" />
      <ShiftGuide />
      {data.units.filter((u) => u.active).length > 1 && (
        <Chips
          label="Unit"
          value={unitId}
          onChange={setUnitId}
          options={[
            { value: "all", label: "All units" },
            ...data.units.filter((u) => u.active).map((u) => ({ value: u.id, label: u.label })),
          ]}
        />
      )}
      <ServiceList
        services={data.services}
        today={today}
        units={data.units}
        names={names}
        unitFilter={unitId}
        highlightId={myId}
      />
    </div>
  );
}
