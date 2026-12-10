// Public career page of a company: every job open to candidates, each leading to its apply page — no HRMS login.
// Reached from "Career page" on the Job posts screen: /careers?company=<company id>. A job created later shows here
// as soon as it is open.
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Briefcase, CalendarDays, Clock, MapPin, Search, Users } from "lucide-react";
import Link, { useSearchParams } from "@/lib/router";
import CareersShell, { CareersBand } from "@/features/recruitment/components/CareersShell";
import { careersPagePath, jobPagePath } from "@/features/recruitment/data/careers_adapter";
import { getCareerJobs } from "@/features/recruitment/integration/careersIntegration";

const dayOf = (iso) =>
  iso
    ? new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "";
const optionsOf = (jobs, key) =>
  [...new Set(jobs.map((j) => j[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b));

export default function CareersListView() {
  const companyId = useSearchParams().get("company") ?? "";
  return <CareersList key={companyId} companyId={companyId} />;
}

function CareersList({ companyId }) {
  // { company, jobs } once loaded; `error` is a CareersError.
  const [state, setState] = useState({});
  const [q, setQ] = useState("");
  const [location, setLocation] = useState("");
  const [department, setDepartment] = useState("");

  useEffect(() => {
    let live = true;
    getCareerJobs(companyId).then(
      (page) => live && setState(page),
      (error) => live && setState({ error }),
    );
    return () => {
      live = false;
    };
  }, [companyId]);

  const { company = "", jobs, error } = state;
  useEffect(() => {
    if (company) document.title = `Careers · ${company}`;
  }, [company]);

  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (jobs ?? []).filter((j) => {
      const text = [j.title, j.code, j.department, j.location, j.jobType, ...j.skills]
        .join(" ")
        .toLowerCase();
      return (
        words.every((w) => text.includes(w)) &&
        (!location || j.location === location) &&
        (!department || j.department === department)
      );
    });
  }, [jobs, q, location, department]);

  if (error || !jobs)
    return (
      <CareersShell company={company}>
        <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
          <div className="rounded-xl border border-[#e3e7ee] bg-white px-8 py-10 text-center">
            <h1 className="text-xl font-semibold">
              {!error
                ? "Loading open positions…"
                : error.code === "not_found"
                  ? "This career page is not valid"
                  : "We could not load the open positions"}
            </h1>
            {error && (
              <p className="mt-2 text-sm text-[#55607a]">
                {error.code === "not_found"
                  ? "Please check the link or ask the recruiter for a new one."
                  : error.message}
              </p>
            )}
          </div>
        </div>
      </CareersShell>
    );

  const locations = optionsOf(jobs, "location");
  const departments = optionsOf(jobs, "department");
  const filtered = Boolean(q.trim() || location || department);
  const select =
    "h-11 rounded-md border border-[#cdd4df] bg-white px-3 text-sm outline-none focus:border-[var(--t)]";

  return (
    <CareersShell company={company} home={careersPagePath(companyId)}>
      <CareersBand>
        <p className="text-xs font-medium tracking-wide text-white/70 uppercase">Careers</p>
        <h1 className="mt-2 text-3xl leading-tight font-semibold break-words sm:text-4xl">
          Build your career at {company}
        </h1>
        <p className="mt-3 max-w-2xl text-sm text-white/85 sm:text-base">
          Explore our open positions and apply online. Choose a role to read the full job
          description and submit your application.
        </p>
        <p className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-sm">
          <Briefcase className="h-4 w-4" />
          {jobs.length} open position{jobs.length === 1 ? "" : "s"}
        </p>
      </CareersBand>

      <main className="mx-auto max-w-[1320px] px-4 py-6 sm:px-6 lg:py-8">
        {jobs.length > 0 && (
          <div className="mb-5 flex flex-wrap gap-3 rounded-xl border border-[#e3e7ee] bg-white p-3">
            <label className="flex h-11 min-w-[220px] flex-1 items-center gap-2 rounded-md border border-[#cdd4df] px-3 focus-within:border-[var(--t)]">
              <Search className="h-4 w-4 shrink-0 text-[#6b7686]" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search by job title, skill or keyword"
                aria-label="Search jobs"
                className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-sm outline-none placeholder:text-[#8a94a6] focus:ring-0"
              />
            </label>
            {locations.length > 1 && (
              <select
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                aria-label="Location"
                className={select}
              >
                <option value="">All locations</option>
                {locations.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            )}
            {departments.length > 1 && (
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                aria-label="Department"
                className={select}
              >
                <option value="">All departments</option>
                {departments.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            )}
          </div>
        )}

        {jobs.length > 0 && (
          <p className="mb-3 text-sm text-[#55607a]">
            {filtered
              ? `${shown.length} of ${jobs.length} positions match`
              : `Showing ${jobs.length} open position${jobs.length === 1 ? "" : "s"}`}
          </p>
        )}

        {shown.length === 0 ? (
          <div className="rounded-xl border border-[#e3e7ee] bg-white px-8 py-14 text-center">
            <Briefcase className="mx-auto h-9 w-9 text-[#b6c0cf]" />
            <h2 className="mt-3 text-lg font-semibold">
              {jobs.length ? "No positions match your search" : "No open positions right now"}
            </h2>
            <p className="mt-1 text-sm text-[#55607a]">
              {jobs.length
                ? "Try a different keyword or clear the filters."
                : "Please check back later: new openings are listed here as soon as they are posted."}
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {shown.map((job) => (
              <li key={job.id}>
                <JobCard job={job} href={jobPagePath(job, companyId)} />
              </li>
            ))}
          </ul>
        )}
      </main>
    </CareersShell>
  );
}

function JobCard({ job, href }) {
  const facts = [
    [MapPin, job.location],
    [Briefcase, job.jobType],
    [Clock, job.experience],
    [Users, job.positions && `${job.positions} opening${Number(job.positions) === 1 ? "" : "s"}`],
    [CalendarDays, job.deadline && `Apply by ${dayOf(job.deadline)}`],
  ].filter(([, text]) => text);
  return (
    <Link
      href={href}
      className="group block rounded-xl border border-[#e3e7ee] bg-white px-5 py-5 shadow-[0_1px_2px_rgba(16,24,40,0.05)] transition hover:border-[var(--t)] hover:shadow-md sm:px-6"
    >
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-[320px]">
          <p className="text-xs tracking-wide text-[#6b7686] uppercase">
            {[job.department, job.code].filter(Boolean).join("  ·  ")}
          </p>
          <h2 className="mt-1 text-lg font-semibold break-words group-hover:text-[var(--t)]">
            {job.title}
          </h2>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-[#3a4558]">
            {facts.map(([Icon, text]) => (
              <li key={text} className="flex items-center gap-1.5">
                <Icon className="h-4 w-4 shrink-0 text-[#6b7686]" /> {text}
              </li>
            ))}
          </ul>
          {job.summary && (
            <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-[#55607a]">
              {job.summary}
            </p>
          )}
          {job.skills.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {job.skills.slice(0, 6).map((s) => (
                <li
                  key={s}
                  className="rounded-full px-2.5 py-0.5 text-xs font-medium text-[var(--t)]"
                  style={{ background: "color-mix(in srgb, var(--t) 10%, white)" }}
                >
                  {s}
                </li>
              ))}
              {job.skills.length > 6 && (
                <li className="px-1 py-0.5 text-xs text-[#6b7686]">
                  +{job.skills.length - 6} more
                </li>
              )}
            </ul>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
          <span className="inline-flex items-center gap-2 rounded-md bg-[var(--t)] px-4 py-2.5 text-sm font-semibold text-white group-hover:brightness-110">
            View &amp; apply <ArrowRight className="h-4 w-4" />
          </span>
          {job.postedOn && (
            <span className="text-xs text-[#6b7686]">Posted {dayOf(job.postedOn)}</span>
          )}
        </div>
      </div>
    </Link>
  );
}
