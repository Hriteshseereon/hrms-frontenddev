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
| `GET /recruitment/candidate-applications/form/{job_posting_id}` | Loads the form |
| `POST /recruitment/candidate-applications` | Submits the application with the CV |

Please change or confirm:

1. **Accepting responses off.** Both routes must return 409 when the application form is inactive, not only when the job
   is not open or its deadline has passed.
2. **Skills.** `POST` always requires skills, so the form shows them as required even when HR chose optional or hidden.
   Make `POST` follow the form's setting, as for the other fields.
3. **More details in `GET`.** Add company name, department, job type, location, positions, experience, salary and
   required skills if candidates should see them, and the form's `title`, `theme` and `confirmation_message`.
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
- **E-mail.** Send the candidate a mail on shortlist ("your resume is shortlisted for the screening round") and, when HR
  asks, on reject. Suggested body field on both: `"send_email": true`, with `"email_subject"` and `"email_message"`.
  Never include the remark. Today HR's own mail opens with a ready draft; it will be replaced once this exists.
- Return `ats_score` in the list, so scores survive on another device.

Please add `notice_period`, `current_ctc`, `expected_ctc` and `current_company` to the list: without them the details
route is called once per candidate. `status` values must be `Applied`, `Shortlisted`, `Interviewing`, `Finalised`,
`Offered`, `Onboarding` or `Rejected`. Add, edit, interviews and offers are saved in the browser until their routes
exist.

## Security requirements


- Rate limit by IP address, and add a captcha before going live.
- Check the CV's content as well as its extension, and generate the stored file name.
- Store CVs privately, readable only by signed-in HR of that company.
- Enforce one application per email per job in the database.
- Allow the frontend domain in CORS.
- `POST /people/jobs/{job_id}/candidates` currently accepts applications without login. Require login or remove it.
