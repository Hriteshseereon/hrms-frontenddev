// Form pieces and formats shared by the tour screens.
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export const errorText = (err, fallback) => {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string" && detail) return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg.replace(/^Value error, /, "");
  return err?.userMessage || fallback;
};

export const formatDate = (value) =>
  value ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";

export const formatAmount = (value) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(value ?? 0);

export function Field({ label, required, hint, className, children }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label className="text-muted-foreground text-xs font-medium">
        {label} {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
      {hint && <p className="text-muted-foreground text-[11px]">{hint}</p>}
    </div>
  );
}

export function MailFields({ mail, onChange }) {
  return (
    <div className="space-y-3">
      <Field label="Subject" required>
        <Input maxLength={300} value={mail.subject} onChange={(e) => onChange({ ...mail, subject: e.target.value })} />
      </Field>
      <Field label="Message" required>
        <Textarea
          rows={9}
          maxLength={5000}
          value={mail.body}
          onChange={(e) => onChange({ ...mail, body: e.target.value })}
        />
      </Field>
    </div>
  );
}

export const mailIncomplete = (mail) => !!mail && (!mail.subject.trim() || !mail.body.trim());
