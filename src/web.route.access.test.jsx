// Characterization (P1, card 3a-3.2): which page each signed-in route renders for each role. Today no route is
// role-gated (K-1): every role 1 to 6 gets the page of every URL it types. 3a-3.2 adds the route guard (D3) and
// rewrites the rows of the guarded routes on purpose (`Characterization-change: D3 route guard`).
//
// The pages and the header are replaced by one-line stand-ins: what is pinned is which route component the router
// mounts inside the real `Layout`, not what the page does (every page has its own tests).
import { render, screen } from "@testing-library/react";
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
jest.mock("./ui/pages/container/Organization/MyOrganization", () => mockPage("my-organization"));
jest.mock("./ui/pages/container/Dataset/DatasetList", () => mockPage("datasets"));
jest.mock("./ui/pages/container/Dataset/DatasetDetails", () => mockPage("dataset-details"));
jest.mock("./ui/pages/container/Dataset/DatasetSettingTabs", () => mockPage("dataset-settings"));
jest.mock("./ui/pages/container/Dataset/CreateNewDatasetInstance", () => mockPage("create-dataset-instance"));
jest.mock("./ui/pages/container/Dataset/AutomateDatasets", () => mockPage("datasets-automate"));
jest.mock("./ui/pages/container/Dataset/CreateDatasetAndProject", () => mockPage("create-dataset-and-project"));
jest.mock("./ui/pages/container/Transliteration/Transliteration", () => mockPage("transliteration"));
jest.mock("./ui/pages/container/Label-Studio/LSF", () => mockPage("lsf"));
jest.mock("./ui/pages/container/CL-Transcription/AudioTranscriptionLandingPage", () => mockPage("audio"));
jest.mock("./ui/pages/container/OCRTable.jsx/OCRTableAnnotation", () => mockPage("ocr"));

// [url, page name]: one URL per signed-in route of web.route.js (a URL for the shapes with parameters).
const ROUTES = [
  ["/admin", "admin"],
  ["/edit-profile", "edit-profile"],
  ["/Change-Password", "change-password"],
  ["/profile/4", "profile"],
  ["/progress/4", "progress"],
  ["/projects", "projects"],
  ["/projects/9", "project-details"],
  ["/projects/9/projectsetting", "project-settings"],
  ["/analytics", "analytics"],
  ["/workspaces", "workspaces"],
  ["/workspaces/3", "workspace-details"],
  ["/workspaces/3/workspacesetting", "workspace-settings"],
  ["/create-annotation-project/3", "create-annotation-project"],
  ["/create-collection-project/3", "create-collection-project"],
  ["/my-organization/2", "my-organization"],
  ["/datasets", "datasets"],
  ["/datasets/4", "dataset-details"],
  ["/datasets/4/datasetsetting", "dataset-settings"],
  ["/create-Dataset-Instance-Button", "create-dataset-instance"],
  ["/datasets/automate", "datasets-automate"],
  ["/datasets/create-dataset-and-project", "create-dataset-and-project"],
  ["/transliteration/", "transliteration"],
  // Label Studio, audio and OCR screens: outside this task's scope, never guarded.
  ["/projects/9/task/2", "lsf"],
  ["/projects/9/AudioTranscriptionLandingPage/2", "audio"],
  ["/projects/9/OCRTable/2", "ocr"],
];

const ROLES = [1, 2, 3, 4, 5, 6];

const renderAt = (url, role) => {
  window.location.hash = `#${url}`;
  const store = makeStore(role ? { fetchLoggedInUserData: { data: userForRole(role) } } : {});
  return render(
    <Provider store={store}>
      <App />
    </Provider>
  );
};

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("shoonya_access_token", "t");
});

afterEach(() => {
  window.location.hash = "";
});

describe.each(ROLES)("role %i", (role) => {
  test.each(ROUTES)("%s renders its page (today: for every role)", async (url, page) => {
    renderAt(url, role);
    expect(await screen.findByText(`PAGE ${page}`)).toBeInTheDocument();
    expect(await screen.findByText("PAGE header")).toBeInTheDocument();
  });
});

test.each(ROUTES)("signed out, %s goes to the start page", (url) => {
  localStorage.clear();
  renderAt(url);
  expect(window.location.hash).toBe("#/");
  expect(screen.queryByText(/^PAGE /)).toBeNull();
});
