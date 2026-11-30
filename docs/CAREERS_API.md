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

## Application form: new

Each job has its own form. Until these routes exist it is saved only in HR's browser.

- `GET /recruitment/job-postings/{id}/application-form` (login)
- `PUT /recruitment/job-postings/{id}/application-form` (login)

```json
{
  "title": "QA hiring form",
  "description": "Please attach your latest CV.",
  "confirmation": "Your response has been recorded.",
  "theme": "#673ab7",
  "fields": {
    "location": "optional", "currentCompany": "optional", "education": "optional",
    "experienceYears": "required", "noticeDays": "optional", "currentCtc": "hidden",
    "expectedCtc": "optional", "skills": "required", "coverNote": "hidden"
  },
  "questions": [
    { "id": "q1", "label": "Can you relocate?", "description": "", "type": "choice", "required": true, "options": ["Yes", "No"] },
    { "id": "q2", "label": "Rate your SQL", "description": "", "type": "scale", "required": false, "options": [], "max": 5, "minLabel": "Low", "maxLabel": "High" }
  ]
}
```

Name, email, phone and CV are always required. Each key in `fields` is `required`, `optional` or `hidden`. Keep keys
and question IDs exactly as sent. Question types: `short`, `paragraph`, `choice`, `checkboxes`, `dropdown`, `scale`,
`number`, `date`, `time`. A scale runs from 1 to `max` (2 to 10, default 5).

## Public apply page: new, no login

### `GET /public/jobs/{id}`

`{id}` is the posting's UUID. Return only these fields:

```json
{
  "data": {
    "id": "0b8f6c1e-0000-4000-8000-000000000001",
    "code": "PD-001",
    "title": "Python Developer",
    "company_name": "Example Company",
    "department_name": "Engineering",
    "job_type": "Full Time",
    "location": "Bhubaneswar, Odisha",
    "openings": 2,
    "min_experience": 3,
    "max_experience": 6,
    "min_salary": 800000,
    "max_salary": 1400000,
    "skills": ["Python", "SQL"],
    "deadline": "2026-12-31",
    "description": "…",
    "accepting_applications": true,
    "application_form": { "title": "", "description": "", "fields": {}, "questions": [] }
  }
}
```

`accepting_applications` is true when the status is `Open` and the deadline has not passed (Asia/Kolkata). Return 200
with `false` for a closed job, and 404 for an unknown one.

### `POST /public/jobs/{id}/applications`

`multipart/form-data`:

| Field | Type | Required |
|---|---|---|
| `name`, `email`, `phone` | string | Yes |
| `cv` | file: PDF, DOC or DOCX, up to 5 MB | Yes |
| `consent` | `true` | Yes |
| `answers` | JSON text: question ID to a string, or a list for `checkboxes` | Yes (`{}` if none) |
| `experience_years`, `current_ctc`, `expected_ctc`, `notice_days` | number, 0 or more | By the job's form |
| `skills` | string, repeated once per skill | By the job's form |
| `current_company`, `education`, `location`, `cover_note` | string | By the job's form |

Validate against the job's saved form. Empty optional fields are not sent. Set `stage = Applied` and
`source = Career Portal`. Store each answer with its question text, so later form edits do not change it.

Success is 201: `{ "data": { "reference": "CND-0001" } }`. Errors use `{ "detail": "message for the candidate" }`:
404 unknown job, 409 already applied with this email, 410 not accepting applications, 413 CV too large, 422 invalid
field or file, 429 too many requests.

Security requirements:

- Rate limit by IP address, and add a captcha before going live.
- Check the CV's content as well as its extension, and generate the stored file name.
- Store CVs privately, readable only by signed-in HR of that company.
- Enforce one application per email per job in the database.
- Allow the frontend domain in CORS.
- `POST /people/jobs/{job_id}/candidates` currently accepts applications without login. Require login or remove it.
