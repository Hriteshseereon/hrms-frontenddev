// Integration of the Create / Edit job form's dropdowns. The location is picked from Master Data › Job locations.
import { useEffect, useState } from "react";
import jobFormOptionsApi from "@/api/jobFormOptionsApi";
import jobPostingApi from "@/api/jobPostingApi";
import { useSessionStore } from "@/features/auth/data/session-store";
import {
  apiErrorText,
  bodyOf,
  branchesOf,
  pageOf,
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
  locations: [],
  errors: {},
};

/** The Job ID a new posting with this title would get, "" until known. Asked shortly after typing stops. */
export function useNextJobId(title, branchId) {
  const [found, setFound] = useState({ key: "", id: "" });
  const clean = title.trim();
  const key = clean ? `${clean}|${branchId}` : "";
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    const timer = setTimeout(() => {
      jobPostingApi
        .getNextJobId({ job_title: clean, ...(branchId ? { branch_id: branchId } : {}) })
        .then(
          (res) => live && setFound({ key, id: bodyOf(res).job_id ?? "" }),
          () => {}, // the box keeps its hint: the ID is still assigned on save
        );
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, clean, branchId]);
  return found.key === key ? found.id : "";
}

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
      priorities: jobPostingApi.getPriorities().then(bodyOf),
      rounds: allPages(
        (p) => jobFormOptionsApi.getInterviewRounds({ ...p, status: "Active", sort_order: "asc" }),
        100,
      ),
      branches: jobFormOptionsApi.getBranches().then(branchesOf),
      locations: allPages(jobFormOptionsApi.getJobLocations, 200),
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
