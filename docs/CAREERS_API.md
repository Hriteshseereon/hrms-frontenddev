# Recruitment: job posts and applications API

What the frontend uses, and what it still needs from the backend. All paths are under `/api/v1`.

## Job posts: connected

| Route | Used for |
|---|---|
| `GET /recruitment/job-postings/priorities` | Priority dropdown |
| `POST /recruitment/job-postings?branch_id=` | Create job, with the JD file |
| `GET /recruitment/job-postings` | Job table (100 per page, all pages are read) |
| `GET /recruitment/job-postings/{id}` | View, edit, and the details used by ATS |
| `PUT /recruitment/job-postings/{id}` | Edit, status, deactivate / activate, replace JD. Only changed fields are sent |
| `DELETE /recruitment/job-postings/{id}` | Delete a job nobody applied to |
| `GET /recruitment/job-postings/{id}/jd-file` | Download JD |
| `GET /recruitment/job-types`, `/departments`, `/pay-grades`, `/branches` | Dropdowns |
| `GET /super-admin/companies/{id}` | Company address |
| `GET` and `POST /recruitment/job-locations` | Finds the location named like the branch or company address, or creates it |

## Job posts: please change

1. **Location from the address.** A job's location is its branch's address, or the company's when it has no branch.
   Make `location_id` optional and fill `location` from that address. The frontend creates a Job Location per address
   only because `location_id` is required.
2. **Branch on edit.** `PUT` takes `branch_id` as a query parameter, also described as a list filter. Please confirm it
   moves the job to that branch, and add a way to clear it (no branch). The frontend checks `branch_id` in the reply.
3. **Inactive status.** Deactivate currently sets `Closed`. Add `Inactive` if the two must be told apart.
4. **Delete.** Deleting a job with applicants archives it and hides it. Return 409 instead: the user deactivates it.
5. **Job codes.** Never give a deleted job's code to a new job.
6. **Recruitment for every company.** Make `recruitment` a core module, or enable it for all existing and new
   companies. Until then these routes refuse companies that do not have it.
7. **`applicants_count`** must include rejected applicants. Please confirm. It decides between Delete and Deactivate.

## Interview rounds: connected

| Route | Used for |
|---|---|
| `GET`, `POST`, `PUT`, `PATCH`, `DELETE /recruitment/interview-rounds` | Master Data. A round has no job (`job_name` left out) |
| `POST` and `PUT /recruitment/job-postings`, field `interview_round_ids` | The rounds of a job, comma-separated, first round first |
| `GET /recruitment/job-postings/{id}`, `interview_rounds` | The rounds of a job, in order |

## Application form: connected

| Route | Used for |
|---|---|
| `GET /recruitment/application-forms?job_posting_id=` | Finds the form of a job |
| `GET /recruitment/application-forms/{form_id}` | Opens the form editor |
| `POST /recruitment/application-forms` | First save |
| `PUT /recruitment/application-forms/{form_id}` | Later saves (only what changed), Accepting responses |
| `DELETE /recruitment/application-forms/{form_id}/questions/{question_id}` | Deletes a saved question |

Please add:

1. `title`, `theme` (hex color) and `confirmation_message` (text) on the form. They are kept in HR's browser today.
2. The other question types, if wanted: paragraph, checkboxes, dropdown, linear scale, number, date and time. The editor
   offers only short answer and multiple choice until then.

## Application link: connected

`GET /recruitment/job-postings/{id}/application-link`. The frontend uses only its path: HR shares
`<frontend address>/careers/apply/<job-title>/JOB-001?job=<job UUID>`.

Please change or confirm:

1. **Domain.** `<branch or company name>.com` is built from a name, so it may not exist or may belong to someone else,
   and candidates would open a stranger's site. Use a domain we control: one configured URL, or a verified domain per
   company, pointed at this frontend.
2. **Unique reference.** `JOB-001` comes from the number in `PD-001`. Confirm that `QA-001` cannot give `JOB-001` too, and
   that two companies cannot share a domain (two branches can have the same name).
3. **Lookup.** The link has no UUID, so the frontend adds `?job=<UUID>` and sends it to the public routes below. Please
   return it in the link.
4. **Stable links.** Renaming the job or moving its branch changes the link. Links already shared must keep working.

## Public apply page: connected, no login

| Route | Used for |
|---|---|
| `GET /recruitment/candidate-applications/form/{job_posting_id}` | Loads the form and the job's public details (company, branch, location, department, job type, openings, experience, skills) |
| `GET /recruitment/candidate-applications/form/{job_posting_id}/jd-file` | View or download the job description document |
| `POST /recruitment/candidate-applications` | Submits the application with the CV |
| `GET /recruitment/candidate-applications/careers/jobs?company_id=` | Career page (`/careers?company=<id>`): the company's jobs that are open and not past their deadline, newest first |

Please change or confirm:

1. **Accepting responses off.** Both routes must return 409 when the application form is inactive, not only when the job
   is not open or its deadline has passed.
2. **Skills.** `POST` always requires skills, so the form shows them as required even when HR chose optional or hidden.
   Make `POST` follow the form's setting, as for the other fields.
3. **Form look.** The form's `title`, `theme` and `confirmation_message` are still not stored. Salary, pay grade,
   priority and interview rounds are deliberately not public.
4. **`POST` reply.** The candidate needs only `application_reference`. Do not return the internal IDs and the CV
   `download_url` to a caller without login.
5. **Error codes.** 409 means both "already applied" and "closed". Add a code to tell them apart.

## Candidates applied: connected

| Route | Used for |
|---|---|
| `GET /recruitment/candidate-applications` | Candidates table, form responses, counts, reports (100 per page, all pages are read) |
| `GET /recruitment/candidate-applications/{application_id}` | CTC, notice period, company, cover note and answers |
| `GET /recruitment/candidate-applications/{application_id}/cv` | View and download the CV |

| `POST /recruitment/candidate-applications/shortlisting/run` | Run shortlisting: ATS scores at or above the cut-off |
| `PATCH /recruitment/candidate-applications/{application_id}/shortlist` | Shortlist |
| `PATCH /recruitment/candidate-applications/{application_id}/reject` | Reject |

Please also:

- **Remarks: connected.** Reject sends `{ "remarks": "…" }` and the details return `rejection_remarks`. Please also
  require it, return it in the list (it costs one details call per rejected candidate), and return who shortlisted or
  rejected and when.
- **E-mail: connected** on both Pass screening (`/shortlist`) and Reject, with `send_email`, `subject`, `message` and
  `email_provider`.
- **Stage names.** The screens call the stored stage `Shortlisted` "Screening passed", and a candidate who cleared every
  round "Shortlisted".
- Return `ats_score` in the list, so scores survive on another device.

Please add `notice_period`, `current_ctc`, `expected_ctc` and `current_company` to the list: without them the details
route is called once per candidate. `status` values must be `Applied`, `Shortlisted`, `Interviewing`, `Finalised`,
`Offered`, `Onboarding` or `Rejected`. Add, edit, interviews and offers are saved in the browser until their routes
exist.

## Interviews: connected

`POST /recruitment/candidate-applications/{application_id}/interviews` schedules the job's next round (face to face) and
e-mails the candidate and interviewers. The list and details return `interviews`. They are kept in the existing
`applicants.interview_details` column (no database change). Still to come: round results, virtual interviews and picking
interviewers from the employee list.

## Interview results: connected

| Route | Used for |
|---|---|
| `GET .../{application_id}/interviews/{interview_id}/parameters` | Assessment parameters of the round (their Applies to names the round, or all rounds) |
| `POST .../{application_id}/interviews/{interview_id}/result` | `outcome` pass / hold / reject, `scores`, `feedback`, `next_interview`, or the reject e-mail fields |

After the last round the stored stage is `Finalised`, which the screens call "Shortlisted". Results are kept in
`applicants.interview_details`.

An interview that was put on hold keeps its earlier evaluations in `earlier`.

## Recruitment e-mails

All recruitment e-mails (`app/modules/recruitment/recruitment_email.py`) read as written letters: running text and
links, with no boxes, buttons or pictures, as HTML with a plain-text copy. Pass screening and Reject send exactly the
subject and message HR wrote. The company's logo and colour appear in the offer letter PDF only.

## Offer letter and onboarding details

Tables `recruitment_offers` (one per application: terms, status, candidate details) and `recruitment_offer_documents`
(storage references). Alembic `0066_recruitment_offers`, also applied by the start-up bootstrap.

Status: `sent` -> `accepted` / `declined` -> `submitted` <-> `changes_requested` -> `verified`.
Stage: `Finalised` -> `Offered` -> `Onboarding` (accepted) or `Rejected` (declined) -> `Onboarded`.

HR (signed in), under `/recruitment/candidate-applications/{id}/offer`:

| Route | Does |
| --- | --- |
| `GET` | The offer with the candidate's details and documents |
| `POST` | Send or revise (until accepted): `designation, role, company_name, annual_ctc, joining_date, work_location, valid_until` |
| `POST /resend` | New link by e-mail; the old one stops working |
| `POST /review` | `action` `verify` or `request_changes` (`note`, `documents: [{doc_key, note}]`) |
| `GET /letter`, `GET /documents/{doc_key}` | Files |

Candidate (no login), under `/recruitment/candidate-offer`, with the secret of the link in the `X-Offer-Token` header:
`GET`, `GET /letter`, `POST /response` (`decision`, `signature`, `reason`), `POST /details?submit=` (multipart).

The offer e-mail is a written letter (plain text and links) with the offer letter PDF attached, and two links opening
two separate pages: `<frontend>/offer#<secret>` (acknowledge: accept or decline) and
`<frontend>/offer/documents#<secret>` (personal details and documents, open after accepting).

`<frontend>` is `RECRUITMENT_PORTAL_URL` when set; else the HR user's origin when it is a public one listed in
`CORS_ORIGINS`; else the origin of `APP_LOGIN_URL`. A localhost address is mailed only if configured. Only a SHA-256
of the secret is stored. Identity and bank numbers are masked on the candidate's pages.

### Onboarding (candidate -> employee)

`Onboard` (verified candidates) opens `/org/employees?onboard=<application id>`: the employee module's own onboarding
form, filled from the offer (details, previous employment, documents, joining date, CTC, the job's company/branch).
The employee is created through the usual `POST /employees/form`. Then
`POST /recruitment/candidate-applications/{id}/offer/onboarded {employee_id}` stores the employee on the offer, moves
the stage to `Onboarded` and closes the candidate's link. If that call is lost, `GET .../offer` returns
`existing_employee` (same personal e-mail, created after verification) and the screen offers to finish.
Columns: alembic `0067_recruitment_offer_employee`.

Backend code of recruitment: `app/modules/recruitment/` (job_postings, application_forms, candidate_applications,
interviews, offers, recruitment_email.py).

## Security requirements


- Rate limit by IP address, and add a captcha before going live.
- Check the CV's content as well as its extension, and generate the stored file name.
- Store CVs privately, readable only by signed-in HR of that company.
- Enforce one application per email per job in the database.
- Allow the frontend domain in CORS.
- `POST /people/jobs/{job_id}/candidates` currently accepts applications without login. Require login or remove it.
