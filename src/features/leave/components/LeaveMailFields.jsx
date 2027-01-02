// The mail box of the leave actions: the subject and message the person may edit before it is sent. The leave details,
// approval status and company logo are added to the mail by the server.
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export const mailReady = (mail) => Boolean(mail?.subject.trim() && mail?.body.trim());

export function LeaveMailFields({ mail, onChange }) {
  return (
    <div className="space-y-3">
      <label className="block space-y-1.5">
        <span className="text-muted-foreground text-xs font-semibold">
          Subject <span className="text-destructive">*</span>
        </span>
        <Input
          maxLength={300}
          value={mail.subject}
          onChange={(e) => onChange({ ...mail, subject: e.target.value })}
        />
      </label>
      <label className="block space-y-1.5">
        <span className="text-muted-foreground text-xs font-semibold">
          Message <span className="text-destructive">*</span>
        </span>
        <Textarea
          rows={9}
          maxLength={5000}
          value={mail.body}
          onChange={(e) => onChange({ ...mail, body: e.target.value })}
        />
      </label>
      <p className="text-muted-foreground text-[11px]">
        The greeting, leave details, approval status and your name are added automatically.
      </p>
    </div>
  );
}
