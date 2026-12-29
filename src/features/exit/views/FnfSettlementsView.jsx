import { PackageCheck } from "lucide-react";
import { FnfSettlements } from "@/features/exit/components/FnfSettlements";

/** People → Full & Final Settlements: the settlements the signed-in user may read and work on. */
export default function FnfSettlementsView() {
  return (
    <div className="space-y-4">
      <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
        <PackageCheck className="text-primary h-6 w-6" /> Full &amp; Final Settlements
      </h1>
      <FnfSettlements />
    </div>
  );
}
