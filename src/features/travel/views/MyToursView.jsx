// Employee portal — My Tours: ask for a tour and follow its approval. An approver also sees "Approvals".
import { useEffect, useState } from "react";
import { Plane } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TourRequests } from "@/features/travel/components/TourRequests";
import { tourFlowApi } from "@/api/tourApi";

function EmpTours() {
  const [mySteps, setMySteps] = useState([]);
  useEffect(() => {
    let alive = true;
    tourFlowApi
      .get()
      .then((flow) => alive && setMySteps(flow.my_steps ?? []))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <Plane className="text-primary h-6 w-6" /> My Tours
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">Business tour requests and their approval status.</p>
      </div>
      <Tabs defaultValue="mine">
        <TabsList>
          <TabsTrigger value="mine">My requests</TabsTrigger>
          {mySteps.length > 0 && <TabsTrigger value="team">Approvals</TabsTrigger>}
        </TabsList>
        <TabsContent value="mine" className="pt-4">
          <TourRequests mine />
        </TabsContent>
        {mySteps.length > 0 && (
          <TabsContent value="team" className="pt-4">
            <TourRequests hideNew />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

export default EmpTours;
