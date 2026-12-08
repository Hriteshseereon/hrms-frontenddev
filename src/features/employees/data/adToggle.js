// Wording and rules of the "Create Active Directory (Windows) ID" switch on the onboarding form. Free of React.

/** The switch is drawn only when the server says so; otherwise nothing about Active Directory is shown or sent. */
export const showAdToggle = (options) => options?.show_toggle === true;

/** Helper text under the switch, from the server's `single_mail` flag and the switch position. */
export function adToggleHelp(options, on) {
  if (options?.single_mail) {
    return on
      ? "One email with one password, which works for both Windows and HRMS."
      : "Only an HRMS login (work email + password) is emailed.";
  }
  return on
    ? "A Windows ID is created and its password is emailed separately."
    : "Only an HRMS login is created.";
}

/**
 * Form field for POST /employees/form: "true" / "false" as a string when the switch is shown, nothing otherwise.
 * It is sent explicitly even when off: leaving it out would make the server decide (it creates the account).
 */
export function adFormValue(options, on) {
  return showAdToggle(options) ? String(Boolean(on)) : null;
}

/**
 * The success toast for a new employee. `ad_provisioning_status` "PENDING" means the Windows ID is being created and the
 * email follows; anything else keeps the usual wording.
 */
export function credentialsToastText(apiEmployee, fallbackEmail) {
  const to = apiEmployee?.credentials_email_to || fallbackEmail;
  if (apiEmployee?.ad_provisioning_status === "PENDING") {
    return `Windows ID is being created. The credentials email will reach ${to} shortly.`;
  }
  return `Credentials sent to ${to}`;
}
