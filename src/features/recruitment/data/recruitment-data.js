// Recruitment module data layer (mock / in-memory)

export const JOB_TYPES = ["Full Time", "Part Time", "Contract", "Internship"];
export const CANDIDATE_SOURCES = [
  "Referral",
  "LinkedIn",
  "Naukri",
  "Career Portal",
  "Walk-in",
  "Agency",
];
export const INTERVIEW_TYPES = ["Telephonic", "Video Call", "Face to Face", "Technical Test"];
export const PRIORITIES = ["Low", "Medium", "High", "Urgent"];
export const STATUSES = ["Active", "Inactive"];

export const PIPELINE_STAGES = [
  "Applied",
  "Shortlisted",
  "Interviewing",
  "Finalised",
  "Offered",
  "Onboarding",
];

/**
 * @typedef {(typeof PIPELINE_STAGES)[number]} PipelineStage
 */

/**
 * @typedef {Object} JobLocation
 * @property {string} id
 * @property {string} name
 * @property {string} address
 * @property {string} city
 * @property {string} state
 * @property {string} country
 * @property {string} postal
 * @property {string} remote
 * @property {string} status
 */

export const JOB_LOCATIONS = [
  {
    id: "JL-001",
    name: "Bhubaneswar HQ",
    address: "Khandagiri",
    city: "Bhubaneswar",
    state: "Odisha",
    country: "India",
    postal: "751003",
    remote: "No",
    status: "Active",
  },
  {
    id: "JL-002",
    name: "Mumbai BKC",
    address: "One BKC, Bandra East",
    city: "Mumbai",
    state: "Maharashtra",
    country: "India",
    postal: "400051",
    remote: "No",
    status: "Active",
  },
  {
    id: "JL-003",
    name: "Remote India",
    address: "Work from anywhere",
    city: "—",
    state: "—",
    country: "India",
    postal: "—",
    remote: "Yes",
    status: "Active",
  },
];

/**
 * @typedef {Object} JobPosting
 * @property {string} id
 * @property {string} title
 * @property {string} jobType
 * @property {string} location
 * @property {string} branch
 * @property {string} positions
 * @property {string} priority
 * @property {string} minExp
 * @property {string} maxExp
 * @property {string} minSalary
 * @property {string} maxSalary
 * @property {string} deadline
 * @property {string} skills
 * @property {string} description
 * @property {string} portalUrl
 */

/* Master seeds shared by Recruitment Masters (CrudSection) and the forms that read them (Add applicant, Schedule). */
export const SOURCE_MASTER_SEED = [
  { id: "CS-001", name: "Referral", description: "Employee referral programme", status: "Active" },
  {
    id: "CS-002",
    name: "LinkedIn",
    description: "Inbound and outbound sourcing",
    status: "Active",
  },
  {
    id: "CS-003",
    name: "Career Portal",
    description: "Applications from the careers site",
    status: "Active",
  },
  ...CANDIDATE_SOURCES.filter((n) => !["Referral", "LinkedIn", "Career Portal"].includes(n)).map(
    (n, i) => ({
      id: `CS-${String(i + 4).padStart(3, "0")}`,
      name: n,
      description: `${n}`,
      status: "Active",
    }),
  ),
];
export const INTERVIEW_TYPE_MASTER_SEED = [
  { id: "IT-001", name: "Telephonic", description: "Initial screening call", status: "Active" },
  { id: "IT-002", name: "Video Call", description: "Remote panel interview", status: "Active" },
  { id: "IT-003", name: "Face to Face", description: "On-site interview", status: "Active" },
  ...INTERVIEW_TYPES.filter((n) => !["Telephonic", "Video Call", "Face to Face"].includes(n)).map(
    (n, i) => ({
      id: `IT-${String(i + 4).padStart(3, "0")}`,
      name: n,
      description: `${n}`,
      status: "Active",
    }),
  ),
];
