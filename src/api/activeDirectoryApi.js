import SuperAdmin_axios from "./SuperAdmin_axios";

// Active Directory (Windows ID) for employees. All three calls need the employee.edit permission.

/**
 * GET /active-directory/onboarding-options -> { show_toggle, default_on, single_mail, dry_run }
 * `show_toggle` false = the integration is off: the onboarding form shows nothing and sends nothing about it.
 */
export async function getAdOnboardingOptions() {
  const response = await SuperAdmin_axios.get("/active-directory/onboarding-options");
  return response.data;
}

/**
 * GET /employees/{id}/ad-identity -> { provisioning_status, ad_enabled, dry_run, ad_username, ad_upn, ad_email,
 * last_error, last_message, ... }. provisioning_status: NOT_CONFIGURED | PENDING | PROVISIONING | ACTIVE | FAILED | DISABLED.
 */
export async function getAdIdentity(employeeId) {
  const response = await SuperAdmin_axios.get(`/employees/${encodeURIComponent(employeeId)}/ad-identity`);
  return response.data;
}

/** POST /employees/{id}/ad-identity/retry (202). 409 when the account is already active or in progress. */
export async function retryAdIdentity(employeeId) {
  const response = await SuperAdmin_axios.post(`/employees/${encodeURIComponent(employeeId)}/ad-identity/retry`);
  return response.data;
}
