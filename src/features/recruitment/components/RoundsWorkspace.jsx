import { useMemo } from "react";
import { FileText } from "lucide-react";
import { CrudSection } from "@/components/common/CrudSection";
import { STATUSES } from "@/features/recruitment/data/recruitment-data";
import { useActiveOrgId } from "@/features/organization/data/group-data";
import { createInterviewRoundApi } from "@/features/recruitment/data/recruitmentMasterAdapters";

export function RoundsWorkspace() {
  const activeOrgId = useActiveOrgId();
  // Stable adapter, re-created only when the organization changes
  const interviewRoundApi = useMemo(() => createInterviewRoundApi(activeOrgId), [activeOrgId]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Interview Rounds Master</h1>
        <p className="text-muted-foreground text-sm">
          The company's interview rounds. Create Job chooses which of them a job uses, and in what
          order.
        </p>
      </div>
      <CrudSection
        icon={FileText}
        title="Interview Rounds"
        desc="For example HR Screening, Technical Round 1, Final Round."
        addLabel="Add Round"
        idPrefix="IR"
        fields={[
          { key: "name", label: "Name", required: true },
          {
            key: "status",
            label: "Status",
            type: "select",
            options: STATUSES,
            required: true,
            badge: true,
          },
          { key: "description", label: "Description", type: "textarea", full: true },
        ]}
        seed={[]}
        api={interviewRoundApi}
      />
    </div>
  );
}
