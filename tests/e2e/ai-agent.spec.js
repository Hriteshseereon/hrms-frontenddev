// HRMS AI Agent: open with the keyboard, ask, read the streamed answer, and close. The API (including the event
// stream) is mocked, so this runs without a backend or a model and changes no data.
import { test, expect } from "@playwright/test";

const ORG = "22222222-2222-4222-8222-222222222222";
const user = {
  id: "33333333-3333-4333-8333-333333333333",
  email: "me@acme.test",
  full_name: "Own Admin",
  role: "COMPANY_ADMIN",
  organization_id: ORG,
  company_id: "11111111-1111-4111-8111-111111111111",
};
const access = {
  permitted_modules: ["employee", "organization", "administration"],
  permissions: ["employee.view"],
  roles: [],
  branch_scope: "ALL",
  redirect_portal: "org",
  company: { name: "Acme Ltd" },
};

const ANSWER = [
  "Acme has **2 active employees**.",
  "",
  "| Name | Days |",
  "|---|---|",
  "| Asha | 12 |",
  "| Farah | 3 |",
  "",
  "![x](https://evil.example/leak) <img src=x> [a link](https://evil.example/x)",
].join("\n");

const EVENTS = [
  ["conversation", { id: "44444444-4444-4444-8444-444444444444" }],
  ["tool_start", { id: "t1", name: "headcount", label: "Counting employees..." }],
  ["tool_end", { id: "t1", name: "headcount", ok: true }],
  ["stats", { stats: [{ label: "Employees", value: "2" }] }],
  ["text_delta", { text: ANSWER }],
  ["done", { message_id: "55555555-5555-4555-8555-555555555555", sources: [] }],
];
const stream = EVENTS.map(
  ([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`,
).join("");

const json = (route, body) =>
  route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });

async function signIn(page) {
  await page.route(/\/api\/v1\//, (route) =>
    json(route, route.request().method() === "GET" ? { items: [], data: [], total: 0 } : {}),
  );
  await page.route(/\/api\/v1\/auth\/login/, (route) =>
    json(route, {
      access_token: "test-token",
      refresh_token: "test-refresh",
      token_type: "bearer",
      user,
      ...access,
    }),
  );
  await page.route(/\/api\/v1\/me(\?|$)/, (route) => json(route, { user, ...access }));
  await page.route(/\/api\/v1\/ai-agent\/conversations\/[^/]+\/messages/, (route) =>
    route.fulfill({ contentType: "text/event-stream", body: stream }),
  );
  await page.route(/\/api\/v1\/ai-agent\/conversations(\?|$)/, (route) =>
    json(
      route,
      route.request().method() === "POST"
        ? { id: "44444444-4444-4444-8444-444444444444" }
        : { items: [] },
    ),
  );
  await page.goto("/login");
  await page.fill("#u", user.email);
  await page.fill("#p", "Test@12345");
  await page.click("button[type=submit]");
  await expect(page).toHaveURL(/\/org\//);
}

test("asks a question and reads the answer safely", async ({ page }) => {
  const outside = [];
  page.on("request", (r) => r.url().includes("evil.example") && outside.push(r.url()));
  await signIn(page);

  const launcher = page.getByRole("button", { name: "Open HRMS AI Agent" });
  await expect(launcher).toBeVisible();
  await page.keyboard.press("Control+j");
  const panel = page.getByRole("dialog");
  const box = panel.getByRole("textbox", { name: /Ask a question/ });
  await box.fill("How many employees do we have?");
  await box.press("Enter");

  await expect(panel.getByText("2 active employees")).toBeVisible();
  await expect(panel.locator("tbody tr")).toHaveCount(2);
  await panel.getByRole("button", { name: "Days" }).click();
  await expect(panel.locator("tbody tr").first()).toContainText("Farah");
  // Model output never becomes an image or a link.
  await expect(panel.locator("img, a")).toHaveCount(0);
  expect(outside).toEqual([]);

  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(launcher).toBeVisible();
});
