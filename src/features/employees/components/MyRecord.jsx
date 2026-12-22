import { useCallback, useEffect, useState } from "react";
import { Eye } from "lucide-react";
import { toast } from "sonner";
import { getMyDocuments, getMyRecord } from "@/api/meApi";
import { resolveApiUrl } from "@/api/employeeApi";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs";
import { ScrollTabsList } from "@/components/common/ScrollTabs";
import { canOpen, useCurrentUser } from "@/features/auth/data/auth-session";
import { useModuleAccess } from "@/features/auth/data/module-access";
import { DocPreviewDialog } from "@/features/employees/components/DocPreviewDialog";
import {
  AttendanceTab,
  Block,
  CasesTab,
  Fields,
  fmtDay,
  money,
  Muted,
  PayrollTab,
  Rows,
  TimelineTab,
} from "@/features/employees/components/MyRecordTabs";
import { initials } from "@/features/employees/data/employee-directory";
import { maritalLabel } from "@/features/employees/data/profile-fields";

const WORK_MODE = { office: "On-site", remote: "Remote", hybrid: "Hybrid" };
const PLACEMENT = { organisation: "Organisation level", company: "Company", branch: "Branch" };
const PREV_DOCS = [
  ["relieving_letter", "Relieving letter"],
  ["experience_letter", "Experience letter"],
  ["payslip_1", "Payslip 1"],
  ["payslip_2", "Payslip 2"],
  ["payslip_3", "Payslip 3"],
  ["form16", "Form 16"],
];
const join = (...v) => v.filter(Boolean).join(" · ");
const range = (...v) => v.filter(Boolean).join(" – ");

function EmptyState({ children }) {
  return (
    <Card className="shadow-card">
      <CardContent className="text-muted-foreground p-8 text-center text-sm">
        {children}
      </CardContent>
    </Card>
  );
}

function PersonCard({ person, hint }) {
  return (
    <div className="border-border flex items-center gap-3 rounded-lg border p-3">
      <Avatar className="h-10 w-10">
        {person.photo_url && (
          <AvatarImage src={resolveApiUrl(person.photo_url)} alt={person.name} />
        )}
        <AvatarFallback className="bg-muted text-foreground text-xs">
          {initials(person.name || "?")}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <div className="truncate text-sm font-medium">{person.name}</div>
        <div className="text-muted-foreground truncate text-xs">
          {join(person.designation, person.department) || hint}
        </div>
      </div>
    </div>
  );
}

function Contact({ label, person }) {
  return (
    <div>
      <div className="text-muted-foreground mb-1 text-xs">{label}</div>
      <PersonCard person={person} hint={person.email} />
      <div className="text-muted-foreground mt-1 text-xs">{join(person.email, person.phone)}</div>
    </div>
  );
}

// Every section of GET /me/record this screen shows (the hierarchy is not shown, so it is not asked for).
const SECTIONS = ["profile", "statutory", "job", "documents"];

/**
 * Employee-portal "My record": GET /me/record (scoped by the token) plus the Payroll, Attendance & Leave,
 * Cases & Letters and Timeline tabs from the endpoints those modules already use. Performance, Training and Assets
 * stay out until the backend returns them for the employee. Changes go through the one "Edit profile" button on
 * My Profile, which opens every editable field; Job & Org is HR's.
 */
export function MyRecord() {
  const [rec, setRec] = useState(null);
  const [docs, setDocs] = useState([]);
  const [state, setState] = useState("loading"); // loading | ok | missing | error
  const [tab, setTab] = useState("profile");
  const [preview, setPreview] = useState(null);
  const me = useCurrentUser();
  const moduleOn = useModuleAccess();
  const can = (route) => canOpen(me.role, route) && moduleOn(route);

  const load = useCallback(async () => {
    try {
      const res = await getMyRecord(SECTIONS);
      setRec(res?.record ?? res);
      setDocs(res?.documents ?? res?.record?.documents ?? []);
      setState("ok");
    } catch (err) {
      setState(err?.response?.status === 404 ? "missing" : "error");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openDoc = (d) => {
    const src = resolveApiUrl(d?.view_url);
    if (!src) {
      toast.error("This document is not available to preview.");
      return;
    }
    setPreview({
      title: d.file_name || d.label || "Document",
      src,
      isPdf: /pdf/i.test(d.content_type ?? "") || /\.pdf$/i.test(d.file_name ?? ""),
    });
  };

  // view_url is signed (~15 min), so the list is refetched right before every preview.
  const previewDocument = async (type) => {
    try {
      const list = await getMyDocuments();
      const items = Array.isArray(list) ? list : (list?.documents ?? list?.items ?? []);
      setDocs(items);
      openDoc(items.find((d) => d.document_type === type));
    } catch {
      toast.error("Could not load the document.");
    }
  };

  // Previous-employment documents live inside the profile section, so that is what gets refetched.
  const previewPrevDoc = async (index, key, label) => {
    try {
      const res = await getMyRecord(["profile"]);
      const doc = (res?.record ?? res)?.previous_employments?.[index]?.documents?.[key];
      openDoc({ ...doc, label });
    } catch {
      toast.error("Could not load the document.");
    }
  };

  if (state === "loading") return <EmptyState>Loading your record…</EmptyState>;
  if (state === "missing")
    return (
      <EmptyState>No employee profile is linked to your account yet. Please contact HR.</EmptyState>
    );
  if (state === "error" || !rec)
    return (
      <EmptyState>
        Could not load your record.{" "}
        <Button variant="link" className="h-auto p-0" onClick={load}>
          Try again
        </Button>
      </EmptyState>
    );

  const education = rec.education ?? [];
  const prev = rec.previous_employments ?? [];
  const shift = rec.shift
    ? join(rec.shift.name, range(rec.shift.start_time, rec.shift.end_time))
    : null;
  const manager = rec.reporting_manager;
  const hr = rec.hr_partner;

  return (
    <div className="space-y-4">
      <Tabs value={tab} onValueChange={setTab}>
        <ScrollTabsList>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="job">Job & Org</TabsTrigger>
          <TabsTrigger value="documents">Documents</TabsTrigger>
          <TabsTrigger value="payroll">Payroll</TabsTrigger>
          <TabsTrigger value="attendance">Attendance & Leave</TabsTrigger>
          <TabsTrigger value="cases">Cases & Letters</TabsTrigger>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
        </ScrollTabsList>

        <TabsContent value="profile" className="space-y-4 pt-4">
          <Block title="Personal">
            <Fields
              items={[
                [
                  "Full name",
                  rec.full_name || [rec.first_name, rec.last_name].filter(Boolean).join(" "),
                ],
                ["Date of birth", fmtDay(rec.date_of_birth)],
                ["Gender", rec.gender],
                ["Marital status", maritalLabel(rec.marital_status)],
                ["Blood group", rec.blood_group],
                ["Nationality", rec.nationality],
                ["Religion", rec.religion],
                ["Father's name", rec.father_name || rec.father_spouse_name],
                ["Mother's name", rec.mother_name],
                ["Spouse's name", rec.spouse_name],
                ["Place of birth", rec.place_of_birth],
                ["Identification mark", rec.identification_mark],
              ]}
            />
          </Block>

          <Block title="Contact">
            <Fields
              items={[
                ["Work email", rec.work_email],
                ["Personal email", rec.personal_email],
                ["Phone", rec.phone],
                ["WhatsApp", rec.whatsapp_number],
                [
                  "Emergency contact",
                  join(
                    rec.emergency_contact_name,
                    rec.emergency_contact_relationship,
                    rec.emergency_contact_phone,
                  ),
                ],
                ["Current address", rec.current_address],
                ["Permanent address", rec.permanent_address],
                ["LinkedIn", rec.linkedin_url],
                ["GitHub", rec.github_url],
                ["Twitter / X", rec.twitter_url],
                ["Website", rec.website_url],
              ]}
            />
          </Block>

          <Block title="Education">
            {education.length ? (
              <Rows
                rows={education.map((e, i) => ({
                  key: i,
                  title: e.qualification || "—",
                  sub: [
                    join(e.institution, e.university, e.specialization),
                    join(e.year_of_passing, e.percentage),
                  ],
                }))}
              />
            ) : (
              <Muted>No education details on record.</Muted>
            )}
          </Block>

          <Block title="Previous experience">
            {prev.length ? (
              <ul className="divide-border -my-2.5 divide-y">
                {prev.map((e, i) => {
                  const files = PREV_DOCS.filter(([k]) => e.documents?.[k]);
                  return (
                    <li key={i} className="py-2.5">
                      <div className="text-sm font-medium">{join(e.role, e.company) || "—"}</div>
                      <div className="text-muted-foreground text-xs">
                        {join(
                          range(fmtDay(e.from_date), fmtDay(e.to_date)),
                          e.ctc != null && e.ctc !== "" ? `CTC ${e.ctc}` : "",
                          e.reason_for_leaving,
                        )}
                      </div>
                      {files.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {files.map(([k, l]) => (
                            <Button
                              key={k}
                              variant="outline"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              onClick={() => previewPrevDoc(i, k, l)}
                            >
                              <Eye className="h-3 w-3" /> {l}
                            </Button>
                          ))}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Muted>No previous employment on record.</Muted>
            )}
          </Block>

          <Block title="Statutory & bank">
            <Fields
              items={[
                ["PAN", rec.pan_number],
                ["Aadhaar", rec.aadhaar_number],
                ["UAN", rec.uan_number],
                ["ESIC", rec.esic_number],
                ["Driving licence", rec.driving_license_number],
                ["Passport", rec.passport_number],
                ["PF member ID", rec.pf_member_id],
                ["Nominee", rec.nominee_name],
                ["Account holder", rec.bank_account_holder_name],
                ["Bank", rec.bank_name],
                ["Account number", rec.bank_account_number],
                ["IFSC", rec.ifsc_code],
                ["Bank branch", rec.bank_branch],
                ["Account type", rec.bank_account_type],
                ["Payment mode", rec.payment_mode],
              ]}
            />
            {rec.sensitive_masked && (
              <p className="text-muted-foreground mt-3 text-xs">
                Sensitive numbers are masked for your security.
              </p>
            )}
          </Block>
        </TabsContent>

        <TabsContent value="job" className="space-y-4 pt-4">
          <Block title="Employment">
            <Fields
              items={[
                ["Employee code", rec.employee_code],
                ["Company", rec.company_name],
                ["Branch / office", rec.branch_name],
                ["Placement level", PLACEMENT[rec.company_placement]],
                ["Department", rec.department],
                ["Designation", rec.designation],
                ["Date of joining", fmtDay(rec.date_of_joining)],
                ["Confirmation date", fmtDay(rec.confirmation_date)],
                ["Employment type", rec.employment_type],
                ["Status", rec.status],
              ]}
            />
          </Block>
          <Block title="Work">
            <Fields
              items={[
                ["Shift", shift],
                ["Work mode", WORK_MODE[rec.work_mode] || rec.work_mode],
                ["Work location", rec.work_location],
                [
                  "Notice period",
                  rec.notice_period_days != null ? `${rec.notice_period_days} days` : null,
                ],
                [
                  "Probation",
                  rec.probation_months != null ? `${rec.probation_months} months` : null,
                ],
                ["Salary grade", rec.grade],
                // CTC is only returned when the company allows employees to see it.
                ["Annual CTC", rec.ctc != null ? money(rec.ctc) : null],
                ["Wage type", rec.wage_type],
              ]}
            />
          </Block>
          {(manager || hr) && (
            <Block title="Contacts">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {manager && <Contact label="Reporting manager" person={manager} />}
                {hr && <Contact label="HR partner" person={hr} />}
              </div>
            </Block>
          )}
        </TabsContent>

        <TabsContent value="documents" className="space-y-4 pt-4">
          <Block title="My documents">
            {docs.length ? (
              <ul className="divide-border -my-2.5 divide-y">
                {docs.map((d) => (
                  <li key={d.document_type} className="flex items-center gap-4 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{d.label || d.document_type}</div>
                      <div className="text-muted-foreground text-xs">
                        {join(d.file_name, fmtDay(d.uploaded_at))}
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => previewDocument(d.document_type)}
                    >
                      <Eye className="h-3 w-3" /> Preview
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <Muted>No documents uploaded yet.</Muted>
            )}
          </Block>
        </TabsContent>

        <TabsContent value="payroll" className="pt-4">
          <PayrollTab record={rec} can={can} />
        </TabsContent>
        <TabsContent value="attendance" className="pt-4">
          <AttendanceTab can={can} />
        </TabsContent>
        <TabsContent value="cases" className="pt-4">
          <CasesTab can={can} />
        </TabsContent>
        <TabsContent value="timeline" className="pt-4">
          <TimelineTab record={rec} />
        </TabsContent>
      </Tabs>

      <p className="text-muted-foreground text-xs">
        You can edit everything except Job & Org. For job details, raise a Helpdesk ticket and HR
        will correct your record.
      </p>

      <DocPreviewDialog
        open={!!preview}
        onClose={() => setPreview(null)}
        title={preview?.title}
        src={preview?.src}
        isPdf={preview?.isPdf}
      />
    </div>
  );
}
