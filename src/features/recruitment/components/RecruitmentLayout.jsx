import Link from "@/lib/router";
import { usePathname } from "@/lib/router";
import { Navigate } from "react-router-dom";
import { useCanScreen } from "@/features/auth/data/module-access";
import { RECRUITMENT_SCREENS } from "@/features/auth/data/rbac";
import { useSessionStore } from "@/features/auth/data/session-store";
import { KanbanSquare } from "lucide-react";
import { Tabs, TabsTrigger } from "@/components/ui/tabs";
import { ScrollTabsList } from "@/components/common/ScrollTabs";
import {
  useOrgScopeFilter,
  useScopedApplicants,
  useScopedJobPosts,
} from "@/features/recruitment/data/recruitment-engine";
import {
  useLoadCandidates,
  useJobPostings,
} from "@/features/recruitment/integration/useJobPostings";
import { useOffers } from "@/features/recruitment/data/onboarding-data";
import { declinedOffer, hasOffer } from "@/features/recruitment/data/job_posting_adapter";

/**
 * Recruitment is one streamlined flow: Job post → Candidates → Interviews & assessment → Offer, docs & onboarding → Welcome.
 * Masters (job types, sources, interview rounds, locations, assessment parameters) live in Master Data.
 */

function RecruitmentLayout({ children }) {
  const pathname = usePathname();
  const canOn = useCanScreen();
  // Grants are unknown until login / GET /me answered: do not move the user away before that.
  const waiting = useSessionStore((s) => s.isAuthenticated && !s.accessLoaded);
  useJobPostings();
  useLoadCandidates();
  // Counts for the entity in scope (they included every entity's openings, applicants and offers).
  const postings = useScopedJobPosts().filter((p) => (p.status ?? "Open") === "Open");
  const applicants = useScopedApplicants();
  const inScope = useOrgScopeFilter();
  const offers = useOffers().filter((o) => inScope(o.orgId));
  const steps = [
    {
      to: "/org/recruitment/postings",
      screens: [RECRUITMENT_SCREENS.postings],
      label: "Job posts",
      count: postings.length,
      hint: "open",
    },
    {
      to: "/org/recruitment/candidates",
      screens: [RECRUITMENT_SCREENS.candidates, RECRUITMENT_SCREENS.interviews],
      label: "Candidates applied",
      count: applicants.filter((c) => c.stage === "Applied").length,
      hint: "awaiting screening",
    },
    // Interviews and assessments are run from the Candidates page (its Screening / Interviewing / Shortlisted filters).
    {
      to: "/org/recruitment/offers",
      screens: [RECRUITMENT_SCREENS.offers],
      label: "Offer → docs verified → welcome",
      count:
        offers.filter((o) => !["Joined", "Declined", "Expired"].includes(o.status)).length +
        applicants.filter((c) => hasOffer(c) && !declinedOffer(c) && c.stage !== "Onboarded")
          .length,
      hint: "in progress",
    },
  ];
  // The open page decides the highlighted tab; sub-pages keep their parent tab highlighted.
  const activeTab = steps.find((s) => pathname.startsWith(s.to))?.to ?? pathname;
  // A tab is shown when the role has View on one of its screens.
  const tabs = [
    { to: "/org/recruitment", screens: [RECRUITMENT_SCREENS.pipeline] },
    ...steps,
  ].filter((tab) => tab.screens.some((screen) => canOn(screen, "View")));
  const allowed = tabs.some((tab) => tab.to === activeTab);
  if (!allowed && !waiting && tabs.length) return <Navigate to={tabs[0].to} replace />;
  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <KanbanSquare className="text-primary h-6 w-6" /> Recruitment
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          One flow, three steps. Create the job, review who applied and run the interviews, release
          the offer — the candidate signs and uploads documents on their link, HR verifies, welcome
          e-mail goes out and the employee record is created.
        </p>
      </div>
      <Tabs value={activeTab}>
        <ScrollTabsList>
          {tabs.map((s) => (
            <TabsTrigger value={s.to} key={s.to} asChild>
              {s.label ? (
                <Link href={s.to} title={`${s.count} ${s.hint}`}>
                  {s.label}
                  <span className="bg-primary/10 text-primary rounded-full px-1.5 text-xs">
                    {s.count}
                  </span>
                </Link>
              ) : (
                <Link href={s.to}>Pipeline board</Link>
              )}
            </TabsTrigger>
          ))}
        </ScrollTabsList>
      </Tabs>
      {allowed || waiting ? children : null}
    </div>
  );
}

export default RecruitmentLayout;
