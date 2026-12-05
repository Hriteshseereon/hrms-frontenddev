// Integration of the Create / Edit job form's dropdowns and of the job's location.
import { useEffect, useState } from "react";
import jobFormOptionsApi from "@/api/jobFormOptionsApi";
import jobPostingApi from "@/api/jobPostingApi";
import { useSessionStore } from "@/features/auth/data/session-store";
import {
  apiErrorText,
  bodyOf,
  branchesOf,
  findLocation,
  pageOf,
  toLocationPayload,
  toOptions,
} from "@/features/recruitment/data/job_posting_adapter";

async function allPages(call, pageSize) {
  const rows = [];
  for (let page = 1; ; page += 1) {
    const { items, total } = pageOf(await call({ page, page_size: pageSize }));
    rows.push(...items);
    if (!items.length || rows.length >= (total ?? rows.length)) return rows;
  }
}

const EMPTY = {
  loading: true,
  jobTypes: [],
  departments: [],
  grades: [],
  priorities: [],
  rounds: [],
  branches: [],
  company: null,
  errors: {},
};

/** Reloaded each time the form opens, so a master added a moment ago is listed. */
export function useJobFormOptions(open) {
  const companyId = useSessionStore((s) => s.scopeCompanyId || s.companyId);
  const [state, setState] = useState(EMPTY);

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setState(EMPTY);
    const calls = {
      jobTypes: allPages(jobFormOptionsApi.getJobTypes, 200),
      departments: allPages(jobFormOptionsApi.getDepartments, 100),
      grades: allPages(jobFormOptionsApi.getPayGrades, 100),
      priorities: jobPostingApi.getPriorities().then(bodyOf),
      rounds: allPages(
        (p) => jobFormOptionsApi.getInterviewRounds({ ...p, status: "Active", sort_order: "asc" }),
        100,
      ),
      branches: jobFormOptionsApi.getBranches().then(branchesOf),
      company: companyId
        ? jobFormOptionsApi.getCompany(companyId).then(bodyOf)
        : Promise.resolve(null),
    };
    Promise.allSettled(Object.values(calls)).then((results) => {
      if (!live) return;
      const errors = {};
      const value = {};
      Object.keys(calls).forEach((k, i) => {
        if (results[i].status === "fulfilled") value[k] = results[i].value;
        else errors[k] = apiErrorText(results[i].reason, "Could not load this list.");
      });
      setState({ loading: false, ...toOptions(value, companyId), errors });
    });
    return () => {
      live = false;
    };
  }, [open, companyId]);

  return state;
}

/** The backend stores a Job Location id: the one named like the address, created the first time it is needed. */
export async function ensureJobLocation(location) {
  const rows = await allPages(jobFormOptionsApi.getJobLocations, 200);
  const found = findLocation(rows, location.name);
  if (found) return found.id;
  return bodyOf(await jobFormOptionsApi.createJobLocation(toLocationPayload(location))).id;
}
