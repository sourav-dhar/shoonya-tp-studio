// Which page each signed-in route renders for each role (D3). It started as the characterization of today's
// behaviour (commit `test(3a-3.2): pin which page each route renders per role`): no route was role-gated (K-1), every
// role 1 to 6 got the page of every URL it typed. The route guard (D3) rewrote the rows of the guarded routes on
// purpose (`Characterization-change: D3 route guard`); the rows of the other routes and the signed-out rows are
// unchanged.
//
// The guard is a convenience for the person using the app; the backend enforces access. What is proven here is that
// the guard in the router decides the same for every spelling of a URL as the table does, and never mounts a
// restricted page's component for a role outside its row.
//
// The pages and the header are replaced by one-line stand-ins: what is pinned is which route component the router
// mounts inside the real `Layout`, not what the page does (every page has its own tests).
import fs from "fs";
import path from "path";
import { matchPath } from "react-router-dom";
import { act, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import App from "./web.route";
import { makeStore } from "./redux/store/store";
import { userForRole } from "./test-utils/users";

// Several screens import "date-fns/esm", which Jest cannot parse (K-107); nothing here renders a date.
jest.mock("date-fns/esm", () => jest.requireActual("date-fns"));

// A stand-in page: it renders its own name. (`mock`-prefixed and a function declaration so that the hoisted
// jest.mock factories below can call it.)
function mockPage(name) {
  return { __esModule: true, default: () => require("react").createElement("p", null, `PAGE ${name}`) };
}

jest.mock("./ui/pages/component/common/Header", () => mockPage("header"));
jest.mock("./ui/pages/container/Admin/DashBoard", () => mockPage("admin"));
jest.mock("./ui/pages/container/UserManagement/EditProfile", () => mockPage("edit-profile"));
jest.mock("./ui/pages/container/UserManagement/ChangePassword", () => mockPage("change-password"));
jest.mock("./ui/pages/container/UserManagement/ProfilePage", () => mockPage("profile"));
jest.mock("./ui/pages/container/UserManagement/ProgressPage", () => mockPage("progress"));
jest.mock("./ui/pages/container/Project/ProjectList", () => mockPage("projects"));
jest.mock("./ui/pages/container/Project/ProjectDetails", () => mockPage("project-details"));
jest.mock("./ui/pages/container/Project/ProjectSetting", () => mockPage("project-settings"));
jest.mock("./ui/pages/container/Progress/ProgressList", () => mockPage("analytics"));
jest.mock("./ui/pages/container/Workspace/WorkSpaceList", () => mockPage("workspaces"));
jest.mock("./ui/pages/container/Workspace/WorkSpaceDetails", () => mockPage("workspace-details"));
jest.mock("./ui/pages/container/Workspace/WorkspaceSettingTabs", () => mockPage("workspace-settings"));
jest.mock("./ui/pages/container/Workspace/AnnotationProject", () => mockPage("create-annotation-project"));
jest.mock("./ui/pages/container/Workspace/CollectionProject", () => mockPage("create-collection-project"));
jest.mock("./ui/pages/container/AnnotationSchema/SchemaBuilder", () => mockPage("form-builder"));
jest.mock("./ui/pages/container/AnnotationSchema/ProjectQuestionsPage", () => mockPage("project-questions"));
jest.mock("./ui/pages/container/AnnotationSchema/AnswersPage", () => mockPage("project-answers"));
jest.mock("./ui/pages/container/Organization/MyOrganization", () => mockPage("my-organization"));
jest.mock("./ui/pages/container/Dataset/DatasetList", () => mockPage("datasets"));
jest.mock("./ui/pages/container/Dataset/DatasetDetails", () => mockPage("dataset-details"));
jest.mock("./ui/pages/container/Dataset/DatasetSettingTabs", () => mockPage("dataset-settings"));
jest.mock("./ui/pages/container/HubImport/HubImportWizard", () => mockPage("hub-import"));
jest.mock("./ui/pages/container/Dataset/CreateNewDatasetInstance", () => mockPage("create-dataset-instance"));
jest.mock("./ui/pages/container/Dataset/AutomateDatasets", () => mockPage("datasets-automate"));
jest.mock("./ui/pages/container/Dataset/CreateDatasetAndProject", () => mockPage("create-dataset-and-project"));
jest.mock("./ui/pages/container/Transliteration/Transliteration", () => mockPage("transliteration"));
jest.mock("./ui/pages/container/Label-Studio/LSF", () => mockPage("lsf"));
jest.mock("./ui/pages/container/CL-Transcription/AudioTranscriptionLandingPage", () => mockPage("audio"));
jest.mock("./ui/pages/container/OCRTable.jsx/OCRTableAnnotation", () => mockPage("ocr"));

// [url, page name, roles that get the page]. One URL per signed-in route of web.route.js (a URL for the shapes with
// parameters). The role lists are written out here on purpose, not read from routeAccess.js: they are the expected
// result the table is checked against.
const ALL = [1, 2, 3, 4, 5, 6];
const ROUTES = [
  ["/admin", "admin", [5, 6]],
  ["/edit-profile", "edit-profile", ALL],
  ["/Change-Password", "change-password", ALL],
  ["/profile/4", "profile", ALL],
  ["/progress/4", "progress", ALL],
  ["/projects", "projects", ALL],
  ["/projects/9", "project-details", ALL],
  ["/projects/9/projectsetting", "project-settings", [4, 5, 6]],
  ["/projects/9/questions", "project-questions", [4, 5, 6]],
  ["/projects/9/answers", "project-answers", [4, 5, 6]],
  ["/analytics", "analytics", ALL],
  ["/workspaces", "workspaces", [4, 5, 6]],
  ["/workspaces/3", "workspace-details", [4, 5, 6]],
  ["/workspaces/3/workspacesetting", "workspace-settings", [4, 5, 6]],
  ["/create-annotation-project/3", "create-annotation-project", [4, 5, 6]],
  ["/create-collection-project/3", "create-collection-project", [4, 5, 6]],
  ["/annotation-schema/new", "form-builder", [4, 5, 6]],
  ["/my-organization/2", "my-organization", [5, 6]],
  ["/datasets", "datasets", [4, 5, 6]],
  ["/datasets/4", "dataset-details", [4, 5, 6]],
  ["/datasets/4/datasetsetting", "dataset-settings", [4, 5, 6]],
  ["/datasets/4/import-from-hub", "hub-import", [5, 6]],
  ["/create-Dataset-Instance-Button", "create-dataset-instance", [4, 5, 6]],
  ["/datasets/automate", "datasets-automate", [5, 6]],
  ["/datasets/create-dataset-and-project", "create-dataset-and-project", [5, 6]],
  ["/transliteration/", "transliteration", ALL],
  // Label Studio, audio and OCR screens: outside this task's scope, never guarded.
  ["/projects/9/task/2", "lsf", ALL],
  ["/projects/9/AudioTranscriptionLandingPage/2", "audio", ALL],
  ["/projects/9/OCRTable/2", "ocr", ALL],
];

const GUARDED = ROUTES.filter(([, , roles]) => roles.length < ALL.length);

const NOT_AVAILABLE = "Not available for your role";

const renderAt = (url, role, preloadedState) => {
  window.location.hash = `#${url}`;
  const store = makeStore(role ? { fetchLoggedInUserData: { data: userForRole(role) } } : preloadedState);
  return render(
    <Provider store={store}>
      <App />
    </Provider>
  );
};

const noPage = () => expect(screen.queryByText(/^PAGE (?!header)/)).toBeNull();

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("shoonya_access_token", "t");
});

afterEach(() => {
  window.location.hash = "";
});

describe.each(ALL)("role %i", (role) => {
  const allowed = ROUTES.filter(([, , roles]) => roles.includes(role));
  const denied = ROUTES.filter(([, , roles]) => !roles.includes(role));

  test.each(allowed)("%s renders its page", async (url, page) => {
    renderAt(url, role);
    expect(await screen.findByText(`PAGE ${page}`)).toBeInTheDocument();
    expect(screen.queryByText(NOT_AVAILABLE)).toBeNull();
    expect(await screen.findByText("PAGE header")).toBeInTheDocument();
  });

  // `test.each` throws on an empty table: role 6 is denied nothing.
  if (denied.length) {
    test.each(denied)("%s is Not available", async (url, page) => {
      renderAt(url, role);
      expect(await screen.findByRole("heading", { level: 1, name: NOT_AVAILABLE })).toBeInTheDocument();
      expect(screen.queryByText(`PAGE ${page}`)).toBeNull();
      expect(await screen.findByText("PAGE header")).toBeInTheDocument();
    });
  }
});

// The same URL spelled another way reaches the same route in the router, so it must meet the same guard: upper case,
// a trailing slash. A percent escape may match no route at all; then it is the 404, never the page.
describe.each([1, 4])("role %i, other spellings of a guarded URL", (role) => {
  const SPELLINGS = [
    ["upper case", (url) => url.toUpperCase()],
    ["trailing slash", (url) => (url.endsWith("/") ? url : `${url}/`)],
    ["a percent escape", (url) => url.replace(/[a-z]/, (c) => `%${c.charCodeAt(0).toString(16)}`)],
  ];
  const denied = GUARDED.filter(([, , roles]) => !roles.includes(role));
  test.each(denied.flatMap((route) => SPELLINGS.map(([name, spell]) => [route[0], name, spell(route[0]), route[1]])))(
    "%s, %s never renders the page",
    async (_url, _name, spelled, page) => {
      renderAt(spelled, role);
      await screen.findAllByText(/PAGE header|Page not found|Not available/);
      expect(screen.queryByText(`PAGE ${page}`)).toBeNull();
    }
  );
});

describe.each([4, 5, 6])("role %i, a trailing slash on a URL it may open", (role) => {
  test.each(GUARDED.filter(([, , roles]) => roles.includes(role)))("%s still gets the page", async (url, page) => {
    renderAt(`${url}/`, role);
    expect(await screen.findByText(`PAGE ${page}`)).toBeInTheDocument();
  });
});

describe("the role is not known yet (a reload before `me` answers)", () => {
  test.each(GUARDED)("%s waits and renders nothing of the page", async (url, page) => {
    renderAt(url, undefined, { fetchLoggedInUserData: { data: [] } });
    expect(await screen.findByRole("status")).toHaveTextContent("Checking access");
    expect(screen.queryByText(`PAGE ${page}`)).toBeNull();
    expect(screen.queryByText(NOT_AVAILABLE)).toBeNull();
  });
  test("a page nobody is kept from renders at once", async () => {
    renderAt("/projects", undefined, { fetchLoggedInUserData: { data: [] } });
    expect(await screen.findByText("PAGE projects")).toBeInTheDocument();
  });
});

test.each(ROUTES)("signed out, %s goes to the start page", (url) => {
  localStorage.clear();
  renderAt(url);
  expect(window.location.hash).toBe("#/");
  noPage();
});

describe("an address no route matches (D3)", () => {
  test.each(ALL)("role %i sees Page not found inside the shell", async (role) => {
    renderAt("/no-such-page", role);
    expect(await screen.findByRole("heading", { level: 1, name: "Page not found" })).toBeInTheDocument();
    expect(await screen.findByText("PAGE header")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to your projects" })).toHaveAttribute("href", "#/projects");
  });
  test("signed out: Page not found, no shell, a link to the start page", () => {
    localStorage.clear();
    renderAt("/no-such-page");
    expect(screen.getByRole("heading", { level: 1, name: "Page not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to the start page" })).toHaveAttribute("href", "#/");
    expect(screen.queryByText("PAGE header")).toBeNull();
    expect(window.location.hash).toBe("#/no-such-page");
  });
  // `App` renders once. Someone who signs in after it mounted (the sign-in page itself is a route of it) and then
  // types an unknown address must get the signed-in 404, so the token has to be read when the route renders.
  test("the token is read when the route renders, not when the app mounted", async () => {
    localStorage.clear();
    window.location.hash = "#/";
    render(
      <Provider store={makeStore({ fetchLoggedInUserData: { data: userForRole(1) } })}>
        <App />
      </Provider>
    );
    localStorage.setItem("shoonya_access_token", "t");
    act(() => {
      window.location.hash = "#/no-such-page";
    });
    expect(await screen.findByRole("heading", { level: 1, name: "Page not found" })).toBeInTheDocument();
    expect(await screen.findByText("PAGE header")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to your projects" })).toBeInTheDocument();
  });
  test.each(["/projects/9/task", "/datasets/4/other", "/workspaces/3/workspacesetting/x", "/admin/x"])(
    "%s is a 404, not a guarded page",
    async (url) => {
      renderAt(url, 1);
      expect(await screen.findByRole("heading", { level: 1, name: "Page not found" })).toBeInTheDocument();
      noPage();
    }
  );
});

test("a ?next= address in the query is ignored: there is no redirect to it", async () => {
  renderAt("/admin?next=https://elsewhere.example/", 1);
  expect(await screen.findByRole("heading", { level: 1, name: NOT_AVAILABLE })).toBeInTheDocument();
  expect(window.location.hash).toBe("#/admin?next=https://elsewhere.example/");
});

// Fail closed by test: a route added to web.route.js without a line in ROUTES above (so without a decision about
// roles) or without RoleRoute around its page fails the build. The routes that are not guarded on purpose are
// listed by name here and nowhere else.
describe("every route of web.route.js is accounted for", () => {
  const source = fs
    .readFileSync(path.join(__dirname, "web.route.js"), "utf8")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, ""); // the commented-out routes
  const blocks = source.split("<Route").slice(1).filter((b) => /path="/.test(b));
  const declared = blocks.map((block) => {
    const pattern = block.match(/path="([^"]+)"/)[1];
    return { pattern: pattern.startsWith("/") ? pattern : `/${pattern}`, signedIn: block.includes("<Layout") };
  });

  // Not signed in: the start page, its sibling auth pages, and the catch-all (which is the 404 route).
  const PUBLIC = ["/", "/forgot-password", "/forget-password/confirm/:key/:token", "/invite/:inviteCode", "/*"];
  // Signed in but outside Phase 3 (Label Studio, audio, OCR, CL-transcription): unguarded on purpose.
  const UNGUARDED_ON_PURPOSE = [
    "/projects/:projectId/task/:taskId",
    "/projects/:projectId/review/:taskId",
    "/projects/:projectId/Alltask/:taskId",
    "/projects/:projectId/SuperChecker/:taskId",
    "/projects/:projectId/OCRTable/:taskId",
    "/projects/:projectId/AudioTranscriptionLandingPage/:taskId",
    "/projects/:projectId/ReviewAudioTranscriptionLandingPage/:taskId",
    "/projects/:projectId/SuperCheckerAudioTranscriptionLandingPage/:taskId",
    "/projects/:projectId/AllAudioTranscriptionLandingPage/:taskId",
  ];

  test("the source was parsed", () => {
    expect(declared.length).toBeGreaterThanOrEqual(35);
  });

  test("every route is public, unguarded on purpose, or has a line in ROUTES", () => {
    const missing = declared
      .filter(({ pattern }) => !PUBLIC.includes(pattern) && !UNGUARDED_ON_PURPOSE.includes(pattern))
      .filter(({ pattern }) => !ROUTES.some(([url]) => matchPath({ path: pattern, end: true }, url)))
      .map(({ pattern }) => pattern);
    expect(missing).toEqual([]);
  });

  test("every allow-list entry is a route that exists", () => {
    const patterns = declared.map(({ pattern }) => pattern);
    expect([...PUBLIC, ...UNGUARDED_ON_PURPOSE].filter((p) => !patterns.includes(p))).toEqual([]);
  });

  test("every signed-in route outside the allow-list wraps its page in RoleRoute", () => {
    const unwrapped = blocks
      .filter((block) => block.includes("<Layout"))
      .filter((block) => {
        const pattern = block.match(/path="([^"]+)"/)[1];
        const full = pattern.startsWith("/") ? pattern : `/${pattern}`;
        return !UNGUARDED_ON_PURPOSE.includes(full) && !block.includes("<RoleRoute>");
      })
      .map((block) => block.match(/path="([^"]+)"/)[1]);
    expect(unwrapped).toEqual([]);
  });
});
