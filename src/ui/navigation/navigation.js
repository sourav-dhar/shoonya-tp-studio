import userRole from "../../utils/UserMappedByRole/Roles";

const { Annotator, Reviewer, SuperChecker, WorkspaceManager, OrganizationOwner, Admin } = userRole;

const EVERYONE = [Annotator, Reviewer, SuperChecker, WorkspaceManager, OrganizationOwner, Admin];

// The one role-to-links table (D4). The desktop bar and the mobile drawer both render it, in this order.
// `to(user)` returns the path, or null to leave the link out (no organisation, no Organization link).
export const NAV_LINKS = [
  {
    id: "organization",
    label: "Organization",
    roles: [OrganizationOwner, Admin],
    to: (user) => (user?.organization?.id ? `/my-organization/${user.organization.id}` : null),
  },
  { id: "workspaces", label: "Workspaces", roles: [WorkspaceManager], to: () => "/workspaces" },
  { id: "projects", label: "Projects", roles: EVERYONE, to: () => "/projects" },
  { id: "datasets", label: "Datasets", roles: [WorkspaceManager, OrganizationOwner, Admin], to: () => "/datasets" },
  { id: "analytics", label: "Analytics", roles: EVERYONE, to: () => "/analytics" },
  { id: "admin", label: "Admin", roles: [OrganizationOwner, Admin], to: () => "/admin" },
];

/**
 * The links `user` sees, in table order. `user` is the store's `fetchLoggedInUserData.data`: `[]` until `me` answers,
 * so an unknown role gives no links.
 */
export function navLinksFor(user) {
  const role = user?.role;
  if (!EVERYONE.includes(role)) return [];
  return NAV_LINKS.filter((link) => link.roles.includes(role))
    .map((link) => ({ id: link.id, label: link.label, to: link.to(user) }))
    .filter((link) => link.to !== null);
}

// The mobile drawer is the only navigation on a phone and nothing is rehydrated after a reload (K-44), so while the role
// is unknown (before `me` answers, or after it fails) it keeps the two links it always showed. The desktop bar stays empty.
const DRAWER_FALLBACK_IDS = ["projects", "analytics"];

export function drawerLinksFor(user) {
  const links = navLinksFor(user);
  if (links.length > 0) return links;
  return NAV_LINKS.filter((link) => DRAWER_FALLBACK_IDS.includes(link.id)).map((link) => ({
    id: link.id,
    label: link.label,
    to: link.to(user),
  }));
}
