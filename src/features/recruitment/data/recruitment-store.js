// Legacy candidate API kept for the pipeline board, dashboards and offers — now a thin view over recruitment-engine.ts
// so every recruitment screen reads the same applicants.
import { useMemo } from "react";
import {
  applicantStore,
  useScopedApplicants,
  addApplicant,
  shortlistManually,
} from "@/features/recruitment/data/recruitment-engine";
import { getCurrentUser } from "@/features/auth/data/auth-session";
import { useOffers } from "@/features/recruitment/data/onboarding-data";

/**
 * @typedef {Object} ConvertedEmployee
 * @property {string} empId
 * @property {string} name
 * @property {string} position
 * @property {string} joinedFrom
 */

const toCandidate = (a) => ({
  id: a.id,
  api: Boolean(a.api),
  name: a.name,
  email: a.email,
  phone: a.phone,
  jobType: "Full Time",
  source: a.source,
  position: a.jobTitle,
  currentCompany: a.currentCompany,
  experience: `${a.experienceYears} yrs`,
  currentCtc: `₹\u00A0${a.currentCtc.toLocaleString("en-IN")}`,
  expectedCtc: `₹\u00A0${a.expectedCtc.toLocaleString("en-IN")}`,
  skills: a.skills.join(", "),
  education: a.education,
  stage: a.stage,
});

export function useCandidates() {
  // Scoped to the entity in view — every entity used to see (and move) every other entity's applicants.
  const rows = useScopedApplicants();
  return useMemo(() => rows.filter((a) => a.stage !== "Rejected").map(toCandidate), [rows]);
}
export function useHires() {
  const rows = useScopedApplicants();
  const offers = useOffers();
  // The employee id is the one provisioned by the welcome e-mail (hiring-data), not a made-up "SRN-2xx".
  return useMemo(
    () =>
      rows
        .filter((a) => a.stage === "Onboarding")
        .map((a) => ({
          empId:
            offers.find((o) => o.id === a.offerId || o.candidateId === a.id)?.employeeId ??
            "Pending welcome e-mail",
          name: a.name,
          position: a.jobTitle,
          joinedFrom: a.id,
        })),
    [rows, offers],
  );
}
export function addCandidate(c) {
  const row = addApplicant(
    {
      jobId: "",
      jobTitle: c.position,
      name: c.name,
      email: c.email,
      phone: c.phone,
      source: c.source,
      currentCompany: c.currentCompany,
      experienceYears: Number(String(c.experience).replace(/[^\d.]/g, "")) || 0,
      currentCtc: Number(String(c.currentCtc).replace(/[^\d]/g, "")) || 0,
      expectedCtc: Number(String(c.expectedCtc).replace(/[^\d]/g, "")) || 0,
      skills: c.skills
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      education: c.education,
      noticeDays: 30,
      location: "",
      cvFile: "",
      coverNote: "",
    },
    getCurrentUser().name,
  );
  return row.id;
}
/**
 * Moves an applicant along the pipeline board (kept for the Kanban view). Only the screening step (Applied → Screening)
 * can be moved by hand, and never back: the later stages are produced by their own step — interview feedback finalises, the offer
 * composer makes "Offered", the welcome e-mail makes "Onboarding". Free moves used to create "Offered" candidates without
 * an offer and "Onboarding" candidates without an employee record.
 */
export function moveCandidate(id, stage) {
  const me = getCurrentUser();
  const a = applicantStore.get().find((x) => x.id === id);
  if (!a) return { ok: false, message: "Candidate not found." };
  if (a.stage === "Applied" && stage === "Shortlisted") return shortlistManually(id, me);
  const where = {
    Interviewing:
      "Schedule the interview on the Candidates page to move a candidate to Interviewing",
    Finalised: "A candidate becomes Shortlisted when every interview round is cleared",
    Offered: "Send the offer from the Candidates page to move a candidate to Offered",
    Onboarding: "Send the welcome e-mail from the Offers page to move a candidate to Onboarding",
  };
  return {
    ok: false,
    message: `${where[stage] ?? "This stage is updated by its own action"}. The board itself only moves candidates between Applied and Screening.`,
  };
}
