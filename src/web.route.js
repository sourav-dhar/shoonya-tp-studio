import React from 'react'
import {
  BrowserRouter as Router,
  HashRouter,
  Navigate,
  Route,
  Routes,
} from "react-router-dom";
import { ThemeProvider } from "@mui/material/styles";
import themeDefault from "./ui/theme/theme";
import { authenticateUser } from "./utils/utils";

import Login from "./ui/pages/container/UserManagement/Login"
import ForgotPassword from "./ui/pages/container/UserManagement/ForgotPassword"
import ConfirmForgetPassword from "./ui/pages/container/UserManagement/ConfirmForgetPassword"
import SignUp from "./ui/pages/container/UserManagement/SignUp"
import ChangePassword from "./ui/pages/container/UserManagement/ChangePassword"
import ProfilePage from "./ui/pages/container/UserManagement/ProfilePage"
import ProgressPage from "./ui/pages/container/UserManagement/ProgressPage"
import EditProfile from "./ui/pages/container/UserManagement/EditProfile"
import Dashboard from "./ui/pages/container/Project/ProjectList"
import ProgressList from "./ui/pages/container/Progress/ProgressList"
import DashBoard from "./ui/pages/container/Admin/DashBoard"
import Layout from "./ui/Layout";
import RoleRoute from "./ui/navigation/RoleRoute";
import NotFoundPage from "./ui/pages/container/Errors/NotFoundPage";
import ProjectSetting from "./ui/pages/container/Project/ProjectSetting"
import WorkspaceSettingTabs from "./ui/pages/container/Workspace/WorkspaceSettingTabs"
import DatasetSettingTabs from "./ui/pages/container/Dataset/DatasetSettingTabs"
import CreateDatasetInstanceButton from "./ui/pages/container/Dataset/CreateNewDatasetInstance"
import Transliteration from "./ui/pages/container/Transliteration/Transliteration"
import MyOrganization from "./ui/pages/container/Organization/MyOrganization"
import OCRTableAnnotation from './ui/pages/container/OCRTable.jsx/OCRTableAnnotation';

const Projects = React.lazy(() =>
  import("./ui/pages/container/Project/ProjectDetails")
);
const WorkSpaces = React.lazy(() =>
  import("./ui/pages/container/Workspace/WorkSpaceList")
);
const WorkSpace = React.lazy(() =>
  import("./ui/pages/container/Workspace/WorkSpaceDetails")
);
const AnnotationProject = React.lazy(() =>
  import("./ui/pages/container/Workspace/AnnotationProject")
);
const CollectionProject = React.lazy(() =>
  import("./ui/pages/container/Workspace/CollectionProject")
);
const SchemaBuilder = React.lazy(() =>
  import("./ui/pages/container/AnnotationSchema/SchemaBuilder")
);
const ProjectQuestionsPage = React.lazy(() =>
  import("./ui/pages/container/AnnotationSchema/ProjectQuestionsPage")
);
const AnswersPage = React.lazy(() =>
  import("./ui/pages/container/AnnotationSchema/AnswersPage")
);
const DatasetList = React.lazy(() =>
  import("./ui/pages/container/Dataset/DatasetList")
);
const DatasetDetails = React.lazy(() =>
  import("./ui/pages/container/Dataset/DatasetDetails")
);
const HubImportWizard = React.lazy(() =>
  import("./ui/pages/container/HubImport/HubImportWizard")
);
const AutomateDatasets = React.lazy(() =>
  import("./ui/pages/container/Dataset/AutomateDatasets")
);
const CreateDatasetAndProject = React.lazy(() =>
  import("./ui/pages/container/Dataset/CreateDatasetAndProject")
);
const LSF = React.lazy(() => import("./ui/pages/container/Label-Studio/LSF"));
const ReviewLSF = React.lazy(() =>
  import("./ui/pages/container/Label-Studio/ReviewLSF")
);
const AllTaskLSF = React.lazy(() =>
  import("./ui/pages/container/Label-Studio/AllTaskLSF")
);
const SuperCheckerLSF = React.lazy(() =>
  import("./ui/pages/container/Label-Studio/SuperCheckerLSF")
);
const AudioTranscriptionLandingPage = React.lazy(() =>
  import("./ui/pages/container/CL-Transcription/AudioTranscriptionLandingPage")
);
const ReviewAudioTranscriptionLandingPage = React.lazy(() =>
  import(
    "./ui/pages/container/CL-Transcription/ReviewAudioTranscriptionLandingPage"
  )
);
const SuperCheckerAudioTranscriptionLandingPage = React.lazy(() =>
  import(
    "./ui/pages/container/CL-Transcription/SuperCheckerAudioTranscriptionLandingPage"
  )
);
const AllAudioTranscriptionLandingPage = React.lazy(() =>
  import(
    "./ui/pages/container/CL-Transcription/AllAudioTranscriptionLandingPage"
  )
);

// Signed in the 404 sits inside Layout, so the header stays; signed out it must not go through ProtectedRoute, which
// would redirect to the start page instead of showing it. The token is read when the route renders, not when App does:
// App renders once, so a person who signs in afterwards must still get the signed-in version.
const NotFoundRoute = () =>
  authenticateUser() ? <Layout component={<NotFoundPage />} /> : <NotFoundPage />;

const App = () => {
  const ProtectedRoute = ({ user, children }) => {
    if (!authenticateUser()) {
      return <Navigate to="/" />;
      // return browserhistory.replace("/#/");
    }
    return children;
  };

  const ProtectedRouteWrapper = (component) => {
    return <ProtectedRoute>{component}</ProtectedRoute>;
  };

  return (
    <HashRouter>
        <Routes>
          <Route path="/" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route
            path="/forget-password/confirm/:key/:token"
            element={<ConfirmForgetPassword />}
          />
          <Route path="/invite/:inviteCode" element={<SignUp />} />
          <Route
            path="/admin"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><DashBoard /></RoleRoute>} />
            )}
          />

          <Route
            path="/edit-profile"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><EditProfile /></RoleRoute>} Backbutton={true} />
            )}
          />
          <Route
            path="/Change-Password"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><ChangePassword /></RoleRoute>} Backbutton={true} />
            )}
          />
          <Route
            path="/profile/:id"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><ProfilePage /></RoleRoute>} Backbutton={true} />
            )}
          />
          <Route
            path="/projects"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><Dashboard /></RoleRoute>} />
            )}
          />
          <Route
            path="projects/:id"
            element={ProtectedRouteWrapper(
              <Layout
                component={<RoleRoute><Projects /></RoleRoute>}
                Backbutton={true}
                backPressNavigationPath={"/projects"}
              />
            )}
          />
          <Route
            path="/progress/:id"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><ProgressPage /></RoleRoute>} Backbutton={true} />
            )}
          />
          <Route
            path="projects/:id/projectsetting"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><ProjectSetting /></RoleRoute>} Backbutton={true} />
            )}
          />
          <Route
            path="projects/:id/questions"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><ProjectQuestionsPage /></RoleRoute>} Backbutton={true} />
            )}
          />

          <Route
            path="projects/:id/answers"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><AnswersPage /></RoleRoute>} Backbutton={true} />
            )}
          />

          <Route
            path="projects/:projectId/task/:taskId"
            element={ProtectedRouteWrapper(<Layout component={<LSF />} />)}
          />
          <Route
            path="projects/:projectId/review/:taskId"
            element={ProtectedRouteWrapper(
              <Layout component={<ReviewLSF />} />
            )}
          />
          <Route
            path="projects/:projectId/Alltask/:taskId"
            element={ProtectedRouteWrapper(
              <Layout component={<AllTaskLSF />} />
            )}
          />
          <Route
            path="projects/:projectId/SuperChecker/:taskId"
            element={ProtectedRouteWrapper(
              <Layout component={<SuperCheckerLSF />} />
            )}
          />
          <Route
            path="workspaces/:id"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><WorkSpace /></RoleRoute>} Backbutton={true} />
            )}
          />
          <Route
            path="workspaces/:id/workspacesetting"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><WorkspaceSettingTabs /></RoleRoute>} Backbutton={true} />
            )}
          />
          <Route
            path="create-annotation-project/:id"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><AnnotationProject /></RoleRoute>} Backbutton={true} />
            )}
          />
          <Route
            path="annotation-schema/new"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><SchemaBuilder /></RoleRoute>} Backbutton={true} />
            )}
          />
          <Route
            path="create-collection-project/:id"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><CollectionProject /></RoleRoute>} Backbutton={true} />
            )}
          />
          <Route
            path="workspaces"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><WorkSpaces /></RoleRoute>} />
            )}
          />
          <Route
            path="my-organization/:orgId"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><MyOrganization /></RoleRoute>} />
            )}
          />
          <Route
            path="datasets"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><DatasetList /></RoleRoute>} />
            )}
          />
          <Route
            path="datasets/:datasetId"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><DatasetDetails /></RoleRoute>} Backbutton={true} />
            )}
          />
          <Route
            path="datasets/:datasetId/datasetsetting"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><DatasetSettingTabs /></RoleRoute>} Backbutton={true} />
            )}
          />
          <Route
            path="datasets/:datasetId/import-from-hub"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><HubImportWizard /></RoleRoute>} Backbutton={true} />
            )}
          />
          <Route
            path="datasets/automate"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><AutomateDatasets /></RoleRoute>} Backbutton={true} />
            )}
          />
          <Route
            path="datasets/create-dataset-and-project"
            element={ProtectedRouteWrapper(
              <Layout
                component={<RoleRoute><CreateDatasetAndProject /></RoleRoute>}
                Backbutton={true}
              />
            )}
          />
          <Route
            path="transliteration/"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><Transliteration /></RoleRoute>} Backbutton={true} />
            )}
          />
          <Route
            path="create-Dataset-Instance-Button"
            element={ProtectedRouteWrapper(
              <Layout
                component={<RoleRoute><CreateDatasetInstanceButton /></RoleRoute>}
                Backbutton={true}
              />
            )}
          />

          <Route
            path="analytics"
            element={ProtectedRouteWrapper(
              <Layout component={<RoleRoute><ProgressList /></RoleRoute>} />
            )}
          />
          <Route
            path="projects/:projectId/OCRTable/:taskId"
            element={ProtectedRouteWrapper(
              <Layout component={<OCRTableAnnotation />} />
            )}
          />
          {/* <Route
            path="pro2"
            element={ProtectedRouteWrapper(
              <Layout component={<AudioTranscriptionLandingPage />} />
            )}
          />
          <Route
            path="pro3"
            element={ProtectedRouteWrapper(
              <Layout component={<AudioTranscriptionLandingPage />} />
            )}
          /> */}
          <Route
            path="projects/:projectId/AudioTranscriptionLandingPage/:taskId"
            element={ProtectedRouteWrapper(
              <Layout component={<AudioTranscriptionLandingPage />} />
            )}
          />
          <Route
            path="projects/:projectId/ReviewAudioTranscriptionLandingPage/:taskId"
            element={ProtectedRouteWrapper(
              <Layout component={<ReviewAudioTranscriptionLandingPage />} />
            )}
          />
          <Route
            path="projects/:projectId/SuperCheckerAudioTranscriptionLandingPage/:taskId"
            element={ProtectedRouteWrapper(
              <Layout
                component={<SuperCheckerAudioTranscriptionLandingPage />}
              />
            )}
          />
          <Route
            path="projects/:projectId/AllAudioTranscriptionLandingPage/:taskId"
            element={ProtectedRouteWrapper(
              <Layout component={<AllAudioTranscriptionLandingPage />} />
            )}
          />
          {/* An address no route above matches (D3). */}
          <Route path="*" element={<NotFoundRoute />} />
        </Routes>
    </HashRouter>
  );
};

const AppWrapper = () => {
  return (
    <ThemeProvider theme={themeDefault}>
      <App />
    </ThemeProvider>
  );
};

export default AppWrapper;