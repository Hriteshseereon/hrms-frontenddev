// Active Directory (Windows ID) switch on the Add Employee form, and the Windows ID status on the employee record.
// The API is mocked, so this runs without a backend and creates nothing.
import { test, expect } from "@playwright/test";

const COMPANY = "11111111-1111-4111-8111-111111111111";
const ORG = "22222222-2222-4222-8222-222222222222";
const ME = "33333333-3333-4333-8333-333333333333";
const ASHA = "44444444-4444-4444-8444-444444444444";

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

/**
 * `ad`: the onboarding-options answer (or a status code number for an error). `identity`: the ad-identity answer.
 * Records the multipart body of the create call in `posts`, and the retry calls in `retries`.
 */
async function mockApi(page, { ad, created = {}, identity } = {}) {
  const posts = [];
  const retries = [];
  const user = { id: ME, email: "me@acme.test", full_name: "Own Admin", role: "COMPANY_ADMIN", organization_id: ORG, company_id: COMPANY };
  const access = {
    permitted_modules: ["employee", "attendance", "leave", "payroll", "organization", "administration"],
    permissions: ["employee.edit", "employee.view"],
    roles: [],
    branch_scope: "ALL",
    redirect_portal: "org",
    company: { name: "Acme Ltd" },
  };
  await page.route(/\/api\/v1\//, (route) =>
    json(route, route.request().method() === "GET" ? { items: [], data: [], total: 0 } : {}),
  );
  await page.route(/\/api\/v1\/auth\/login/, (route) =>
    json(route, { access_token: "t", refresh_token: "r", token_type: "bearer", user, ...access }),
  );
  await page.route(/\/api\/v1\/me(\?|$)/, (route) => json(route, { user, ...access }));
  await page.route(/\/api\/v1\/employees(\?|$)/, (route) =>
    json(route, {
      items: [{ id: ASHA, user_id: "55555555-5555-4555-8555-555555555555", employee_code: "E-001", first_name: "Asha", last_name: "Verma", work_email: "asha@acme.test", company_id: COMPANY, status: "Active" }],
      total: 1,
    }),
  );
  await page.route(/\/active-directory\/onboarding-options/, (route) =>
    typeof ad === "number" ? json(route, { detail: "nope" }, ad) : json(route, ad ?? { show_toggle: false, default_on: false, single_mail: false, dry_run: false }),
  );
  await page.route(/\/employees\/form(\?|$)/, (route) => {
    posts.push(route.request().postData() ?? "");
    return json(
      route,
      { id: "99999999-9999-4999-8999-999999999999", employee_code: "E-900", first_name: "Neha", last_name: "Rao", work_email: "neha.rao@acme.test", credentials_email_queued: true, credentials_email_to: "neha@gmail.test", ad_provisioning_status: null, ...created },
      201,
    );
  });
  await page.route(/\/employees\/[^/]+\/ad-identity\/retry/, (route) => {
    retries.push(route.request().url());
    return json(route, { employee_id: ASHA, ad_enabled: true, provisioning_status: "PENDING", dry_run: false }, 202);
  });
  await page.route(/\/employees\/[^/]+\/ad-identity(\?|$)/, (route) =>
    json(route, identity ?? { employee_id: ASHA, ad_enabled: true, provisioning_status: "NOT_CONFIGURED", dry_run: false }),
  );
  return { posts, retries };
}

async function openEmployees(page) {
  await page.goto("/login");
  await page.fill("#u", "me@acme.test");
  await page.fill("#p", "Secret@123");
  await page.click("button[type=submit]");
  await expect(page).toHaveURL(/\/org\/dashboard/);
  await page.goto("/org/employees");
  await expect(page.getByText("Asha Verma")).toBeVisible({ timeout: 60_000 });
}

/** Opens the Add Employee form and fills the required fields. Leaves the form on its Personal tab. */
async function openAddForm(page) {
  await page.getByRole("button", { name: /Add Employee \(Detailed Form\)/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Add New Employee")).toBeVisible();
  await dialog.locator("[name=firstName]").fill("Neha");
  await dialog.locator("[name=lastName]").fill("Rao");
  await dialog.locator("[name=dob]").fill("1995-04-12");
  await dialog.getByRole("combobox").first().click();
  await page.getByRole("option", { name: "Female" }).click();
  await dialog.locator("[name=personalEmail]").fill("neha@gmail.test");
  await dialog.locator("[name=phone]").fill("9876543210");
  return dialog;
}

async function fillJobAndSave(page, dialog) {
  await dialog.getByRole("tab", { name: /Job & Role/ }).click();
  await dialog.locator("[name=employeeCode]").fill("E-900");
  await dialog.locator("[name=doj]").fill("2026-12-01");
  await dialog.locator("[name=ctc]").fill("600000");
  await dialog.getByRole("button", { name: "Create Employee" }).click();
}

const adField = (body) => body.match(/name="create_ad_account"\r?\n\r?\n([^\r\n]*)/)?.[1] ?? null;

test("with the integration off there is no switch and nothing is sent", async ({ page }) => {
  const { posts } = await mockApi(page, { ad: { show_toggle: false, default_on: true, single_mail: false, dry_run: false } });
  await openEmployees(page);
  const dialog = await openAddForm(page);
  await expect(dialog.getByText("Create Active Directory (Windows) ID")).toHaveCount(0);
  await fillJobAndSave(page, dialog);
  await expect(page.getByText("Credentials sent to neha@gmail.test")).toBeVisible();
  expect(posts).toHaveLength(1);
  expect(posts[0]).toContain('name="first_name"');
  expect(adField(posts[0])).toBeNull();
});

test("an options error leaves the form as it was", async ({ page }) => {
  const { posts } = await mockApi(page, { ad: 403 });
  await openEmployees(page);
  const dialog = await openAddForm(page);
  await expect(dialog.getByText("Create Active Directory (Windows) ID")).toHaveCount(0);
  await fillJobAndSave(page, dialog);
  await expect(page.getByText("Credentials sent to neha@gmail.test")).toBeVisible();
  expect(adField(posts[0])).toBeNull();
});

test("the switch starts off even when the server presets it on, and sends false", async ({ page }) => {
  const { posts } = await mockApi(page, { ad: { show_toggle: true, default_on: true, single_mail: true, dry_run: false } });
  await openEmployees(page);
  const dialog = await openAddForm(page);
  const sw = dialog.getByRole("switch", { name: "Create Active Directory (Windows) ID" });
  await expect(sw).not.toBeChecked();
  await expect(dialog.getByText("Only an HRMS login (work email + password) is emailed.")).toBeVisible();
  await fillJobAndSave(page, dialog);
  await expect(page.getByText("Credentials sent to neha@gmail.test")).toBeVisible();
  expect(adField(posts[0])).toBe("false");
});

test("switching it on sends true and the toast says the Windows ID is being created", async ({ page }) => {
  const { posts } = await mockApi(page, {
    ad: { show_toggle: true, default_on: false, single_mail: true, dry_run: true },
    created: { ad_provisioning_status: "PENDING" },
  });
  await openEmployees(page);
  const dialog = await openAddForm(page);
  const sw = dialog.getByRole("switch", { name: "Create Active Directory (Windows) ID" });
  await expect(dialog.getByText("Test mode: no Windows ID is actually created.")).toBeVisible();
  await sw.click();
  await expect(sw).toBeChecked();
  await expect(dialog.getByText("One email with one password, which works for both Windows and HRMS.")).toBeVisible();
  await fillJobAndSave(page, dialog);
  await expect(page.getByText("Windows ID is being created. The credentials email will reach neha@gmail.test shortly.")).toBeVisible();
  expect(adField(posts[0])).toBe("true");
});

test("two-mail wording when single_mail is false", async ({ page }) => {
  await mockApi(page, { ad: { show_toggle: true, default_on: false, single_mail: false, dry_run: false } });
  await openEmployees(page);
  const dialog = await openAddForm(page);
  await expect(dialog.getByText("Only an HRMS login is created.")).toBeVisible();
  await dialog.getByRole("switch", { name: "Create Active Directory (Windows) ID" }).click();
  await expect(dialog.getByText("A Windows ID is created and its password is emailed separately.")).toBeVisible();
});

async function openJobTab(page) {
  await page.getByText("Asha Verma").first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Job & Org" }).click();
  return dialog;
}

test("a failed Windows ID shows its status and Retry queues it again", async ({ page }) => {
  const { retries } = await mockApi(page, {
    identity: { employee_id: ASHA, ad_enabled: true, provisioning_status: "FAILED", dry_run: false, last_error: "Directory unreachable" },
  });
  await openEmployees(page);
  const dialog = await openJobTab(page);
  await expect(dialog.getByTestId("ad-status")).toHaveText("Failed");
  await expect(dialog.getByText("Directory unreachable")).toBeVisible();
  await dialog.getByRole("button", { name: "Retry" }).click();
  await expect(dialog.getByTestId("ad-status")).toHaveText("Pending");
  expect(retries).toHaveLength(1);
  expect(retries[0]).toContain(`/employees/${ASHA}/ad-identity/retry`);
});

test("an employee without a Windows ID shows no card", async ({ page }) => {
  await mockApi(page);
  await openEmployees(page);
  const dialog = await openJobTab(page);
  await expect(dialog.getByText("Employment Details")).toBeVisible();
  await expect(dialog.getByTestId("ad-identity-card")).toHaveCount(0);
});
