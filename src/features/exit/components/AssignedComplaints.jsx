import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { GrievanceDetail, GrievanceTable } from "@/features/exit/components/GrievancePieces";
import { grievanceApi, getErrorMessage } from "@/api/grievanceApi";

const KEY = ["complaints", "assigned-to-me"];
const DONE = ["Resolved", "Closed", "Withdrawn"];

/** The complaints given to the signed-in user (HR Manager, or someone one was forwarded to). */
export function useAssignedComplaints(enabled = true) {
  const query = useQuery({
    queryKey: KEY,
    queryFn: () => grievanceApi.getAdminGrievances({ assignedToMe: true, quiet: true }),
    enabled,
    staleTime: 0,
    retry: false,
  });
  const rows = query.data ?? [];
  return { ...query, rows, open: rows.filter((g) => !DONE.includes(g.status)) };
}

/** Employee portal > Complaints > Assigned to me: where an HR Manager works their complaints. */
export function AssignedComplaints() {
  const qc = useQueryClient();
  const { rows, isLoading, error } = useAssignedComplaints();
  const [openId, setOpenId] = useState(null);
  const item = rows.find((g) => g.id === openId);

  if (isLoading || error)
    return (
      <Card className="shadow-card">
        <CardContent className="text-muted-foreground p-8 text-center text-sm">
          {error ? getErrorMessage(error, "The complaints could not be loaded.") : "Loading complaints…"}
        </CardContent>
      </Card>
    );
  return (
    <>
      <GrievanceTable rows={rows} onOpen={setOpenId} />
      <Dialog open={!!item} onOpenChange={(o) => !o && setOpenId(null)}>
        <DialogContent aria-describedby={undefined} className="max-h-[92vh] overflow-y-auto p-6 sm:max-w-3xl">
          {item && (
            <>
              <DialogHeader className="border-border border-b pb-3">
                <DialogTitle className="text-lg font-bold">{item.subject}</DialogTitle>
              </DialogHeader>
              <div className="pt-4">
                <GrievanceDetail
                  key={item.id}
                  g={item}
                  mode="hr"
                  onRefresh={(change) => {
                    if (change?.forwarded) setOpenId(null);
                    qc.invalidateQueries({ queryKey: KEY });
                  }}
                />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
