import SuperAdmin_axios from "@/api/SuperAdmin_axios";

// Master Data → Payroll & statutory → Statutory configuration: Provident Fund and ESI settings.
const BASE = "/statutory-configurations";

/** Both cards and who saved them last. `source` is "default" until something is saved. */
export const getStatutoryConfiguration = (params = {}) => SuperAdmin_axios.get(BASE, { params });

/** "Save policy". payload: { provident_fund?, esi? } — a card that is left out keeps its values. */
export const saveStatutoryConfiguration = (payload, params = {}) =>
  SuperAdmin_axios.put(BASE, payload, { params });

/** Removes the saved settings of the scope; the response carries the values now in force. */
export const resetStatutoryConfiguration = (params = {}) =>
  SuperAdmin_axios.delete(BASE, { params });

export const getProvidentFundSettings = (params = {}) =>
  SuperAdmin_axios.get(`${BASE}/provident-fund`, { params });

export const saveProvidentFundSettings = (payload, params = {}) =>
  SuperAdmin_axios.put(`${BASE}/provident-fund`, payload, { params });

export const getEsiSettings = (params = {}) => SuperAdmin_axios.get(`${BASE}/esi`, { params });

export const saveEsiSettings = (payload, params = {}) =>
  SuperAdmin_axios.put(`${BASE}/esi`, payload, { params });

/** Statutory default values of both cards. */
export const getStatutoryConfigurationDefaults = () => SuperAdmin_axios.get(`${BASE}/defaults`);
