import Link from "@/lib/router";
import { usePathname } from "@/lib/router";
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
      label: "Job posts",
      count: postings.length,
      hint: "open",
    },
    {
      to: "/org/recruitment/candidates",
      label: "Candidates applied",
      count: applicants.filter((c) => c.stage === "Applied").length,
      hint: "awaiting screening",
    },
    // Finalised candidates (fit for the job, offer not yet created) still sit on this step's "Finalised" tab.
    {
      to: "/org/recruitment/interviews",
      label: "Interview stages & assessment",
      count: applicants.filter(
        (c) => c.stage === "Shortlisted" || c.stage === "Interviewing" || c.stage === "Finalised",
      ).length,
      hint: "passed screening / interviewing / shortlisted",
    },
    {
      to: "/org/recruitment/offers",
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
  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <KanbanSquare className="text-primary h-6 w-6" /> Recruitment
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          One flow, four steps. Create the job, review who applied, run interview stages, release
          the offer — the candidate signs and uploads documents on their link, HR verifies, welcome
          e-mail goes out and the employee record is created.
        </p>
      </div>
      <Tabs value={activeTab}>
        <ScrollTabsList>
          <TabsTrigger value="/org/recruitment" asChild>
            <Link href="/org/recruitment">Pipeline board</Link>
          </TabsTrigger>
          {steps.map((s) => (
            <TabsTrigger value={s.to} key={s.to} asChild>
              <Link href={s.to} title={`${s.count} ${s.hint}`}>
                {s.label}
                <span className="bg-primary/10 text-primary rounded-full px-1.5 text-xs">
                  {s.count}
                </span>
              </Link>
            </TabsTrigger>
          ))}
        </ScrollTabsList>
      </Tabs>
      <>{children}</>
    </div>
  );
}

export default RecruitmentLayout;
