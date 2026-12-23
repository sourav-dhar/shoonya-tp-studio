import { matchRoutes } from "react-router-dom";

// Which roles may open a signed-in page (D3). The roles are the backend's `role` numbers: 1 annotator, 2 reviewer,
// 3 super checker, 4 workspace manager, 5 organisation owner, 6 admin.
//
// This is a convenience for the person using the app: it replaces a page that would only show errors or empty tables
// with a clear "Not available for your role". It is NOT a security control. Anyone can change the JavaScript or call
// the API directly, and the backend checks the role on every request; this table only has to agree with it.
//
// A URL that no row matches is open to every signed-in role (`null`). The Label Studio, audio, OCR and
// CL-transcription screens are not listed on purpose: they are outside Phase 3 and stay as they are.
const row = (pattern, roles) => Object.freeze({ pattern, roles: Object.freeze(roles) });

export const ROUTE_ACCESS = Object.freeze([
  row("/admin", [5, 6]),
  row("/workspaces", [4, 5, 6]),
  row("/workspaces/:id", [4, 5, 6]),
  row("/workspaces/:id/workspacesetting", [4, 5, 6]),
  // The backend lets a manager (4) read the organisation too; the page is the owners' (P-124).
  row("/my-organization/:orgId", [5, 6]),
  // Role 6 reads the datasets of their organisation (to import from Hugging Face). Changing one stays with role 5,
  // a role 4 added to the dataset, and a superuser.
  row("/datasets", [4, 5, 6]),
  row("/datasets/:datasetId", [4, 5, 6]),
  row("/datasets/:datasetId/datasetsetting", [4, 5, 6]),
  // Import from Hugging Face (P4-3a): the backend lets only the organisation's owner and Admins import (D6).
  row("/datasets/:datasetId/import-from-hub", [5, 6]),
  row("/create-Dataset-Instance-Button", [4, 5, 6]),
  // Static rows next to `/datasets/:datasetId`: the match below ranks them first (K-23). Only role 6 can click the
  // buttons that lead here (`DatasetList.jsx` disables them for any other role), but the dataset APIs these pages
  // call accept roles 4, 5 and superusers, so a role-5 owner can use them by address today: the guard keeps that
  // reachability (P-126). Role 4 stays out (the pages are the owners'). Automate itself goes with D2 / 3d.
  row("/datasets/automate", [5, 6]),
  row("/datasets/create-dataset-and-project", [5, 6]),
  row("/projects/:id/projectsetting", [4, 5, 6]),
  // The Questions page of a custom project (data pipeline P2-3): annotators never see the form's history or editor.
  row("/projects/:id/questions", [4, 5, 6]),
  // The Answers page of a custom project (P3-5b): the server gives its figures to those who may change the project.
  row("/projects/:id/answers", [4, 5, 6]),
  row("/create-annotation-project/:id", [4, 5, 6]),
  row("/create-collection-project/:id", [4, 5, 6]),
  // The form builder (data pipeline P2-1b): the roles that may create a custom project.
  row("/annotation-schema/new", [4, 5, 6]),
]);

const ROUTES = ROUTE_ACCESS.map((r) => ({ path: r.pattern }));

/**
 * The roles allowed on `pathname`, or `null` when no row of the table matches (any signed-in role may open it).
 * It uses the router's own matching and ranking (case, trailing slash, percent escapes, static before `:param`), so the
 * table sees the URL exactly as `web.route.js` does.
 */
export function rolesFor(pathname) {
  const matches = matchRoutes(ROUTES, pathname);
  if (!matches) return null;
  const hit = matches[matches.length - 1].route.path;
  return ROUTE_ACCESS.find((r) => r.pattern === hit).roles;
}
