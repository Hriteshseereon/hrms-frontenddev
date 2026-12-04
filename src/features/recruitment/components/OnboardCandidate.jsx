// Onboarding of a verified candidate: loads their details and documents, opens the employee onboarding form with
// them filled in, and marks the candidate Onboarded once the employee is created. The form itself is the employee
// module's own; HR completes Job & Role there.
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCurrentUser } from "@/features/auth/data/auth-session";
import {
  fetchOnboarding,
  markCandidateOnboarded,
} from "@/features/recruitment/integration/useJobPostings";

function Notice({ title, children, actions }) {
  return (
    <DialogContent className="max-w-lg">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription asChild>
          <div>{children}</div>
        </DialogDescription>
      </DialogHeader>
      {actions && <DialogFooter>{actions}</DialogFooter>}
    </DialogContent>
  );
}

const spinner = <Loader2 className="text-muted-foreground mx-auto my-6 h-6 w-6 animate-spin" />;

/** `Form` is the employee onboarding dialog; `onCreated` refreshes the employee list. */
export function OnboardCandidate({ applicationId, Form, onCreated, onClose }) {
  const me = useCurrentUser();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [finish, setFinish] = useState(null); // { busy, error } once the employee exists
  const created = useRef("");

  useEffect(() => {
    let live = true;
    fetchOnboarding(applicationId).then(
      (found) => {
        if (!live) return;
        setData(found);
        if (found.existing) return;
        toast.info(
          `Filled from ${found.name}'s details, with ${found.documents} document(s) attached. Complete Job & Role and create the employee.`,
          { duration: 8000 },
        );
      },
      (err) => live && setError(err.message),
    );
    return () => {
      live = false;
    };
  }, [applicationId]);

  const mark = async () => {
    setFinish({ busy: true, error: "" });
    try {
      await markCandidateOnboarded(applicationId, created.current, me.name);
      toast.success(`${data.name} is now Onboarded`);
      onClose();
    } catch (err) {
      setFinish({ busy: false, error: err.message });
    }
  };

  // The form calls onCreated and then onClose when the employee was created.
  const handleCreated = (employee) => {
    created.current = employee?.id || employee?.employee_id || "";
    onCreated?.(employee);
  };
  const handleClose = () => (created.current ? mark() : onClose());

  let body;
  if (finish)
    body = (
      <Notice
        title="Employee created"
        actions={
          !finish.busy && (
            <>
              <Button variant="outline" onClick={onClose}>
                Close
              </Button>
              <Button onClick={mark}>Try again</Button>
            </>
          )
        }
      >
        {finish.busy ? (
          spinner
        ) : (
          <p className="text-destructive">
            The employee was created, but the candidate is not marked Onboarded yet: {finish.error}
          </p>
        )}
      </Notice>
    );
  else if (error)
    body = (
      <Notice
        title="Cannot onboard this candidate"
        actions={<Button onClick={onClose}>Close</Button>}
      >
        <p>{error}</p>
      </Notice>
    );
  else if (!data) body = <Notice title="Loading the candidate's details…">{spinner}</Notice>;
  else if (data.existing)
    body = (
      <Notice
        title="This employee is already created"
        actions={
          <>
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
            <Button
              onClick={() => {
                created.current = data.existing.id;
                mark();
              }}
            >
              Mark Onboarded
            </Button>
          </>
        }
      >
        <p>
          {data.existing.name} (Employee {data.existing.code}) was created with {data.name}'s e-mail
          after the details were verified. Only the recruitment status is left.
        </p>
      </Notice>
    );
  else body = <Form prefill={data.prefill} onCreated={handleCreated} onClose={handleClose} />;

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !finish?.busy && (finish ? onClose() : handleClose())}
    >
      {body}
    </Dialog>
  );
}
