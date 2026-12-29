import { Plane } from "lucide-react";
import { TourRequests } from "@/features/travel/components/TourRequests";

function OrgTours() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <Plane className="text-primary h-6 w-6" /> Tours &amp; Travel
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Tour requests of employees. HR can also raise a tour for an employee; both follow the same approval flow.
        </p>
      </div>
      <TourRequests />
    </div>
  );
}

export default OrgTours;
