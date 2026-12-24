import SuperAdmin_axios from "@/api/SuperAdmin_axios";

// Master Data → Salary configuration: salary structures by grade and employee category.
const BASE = "/salary-configurations";
const one = (id) => `${BASE}/${encodeURIComponent(id)}`;

/** Dropdown values (wage types, employee categories, sections, bases) and the default component templates. */
export const getSalaryConfigurationOptions = () => SuperAdmin_axios.get(`${BASE}/options`);

/** params: page, page_size, wage_type, employee_category, is_active, search */
export const getSalaryConfigurations = (params = {}) => SuperAdmin_axios.get(BASE, { params });

export const getSalaryConfigurationById = (id) => SuperAdmin_axios.get(one(id));

export const createSalaryConfiguration = (payload) => SuperAdmin_axios.post(BASE, payload);

/** Full update: the component list is replaced. */
export const updateSalaryConfiguration = (id, payload) => SuperAdmin_axios.put(one(id), payload);

export const deleteSalaryConfiguration = (id) => SuperAdmin_axios.delete(one(id));

/** Salary calculator of a saved structure. params: annual_ctc, working_days (days of the month; the current month when omitted) */
export const calculateSalaryConfiguration = (id, params = {}, config = {}) =>
  SuperAdmin_axios.get(`${one(id)}/calculate`, { ...config, params });

/** Salary calculator of a structure that is still being edited (nothing is saved). */
export const previewSalaryConfiguration = (payload, annualCtc, config = {}) =>
  SuperAdmin_axios.post(`${BASE}/calculate`, payload, {
    ...config,
    params: annualCtc ? { annual_ctc: annualCtc } : {},
  });
