import UserRolesList from "./UserRolesList";
import userRole from "./Roles";

// The role ids a picker offers to the signed-in user. Only an organisation owner (or a superuser) may make somebody an
// Organisation Owner, so the Admin role is not offered it, unless the person being edited is one already.
const assignableRoles = (signedInRole, currentRole) =>
  Object.keys(UserRolesList).filter(
    (id) =>
      signedInRole !== userRole.Admin ||
      Number(id) !== userRole.OrganizationOwner ||
      Number(currentRole) === userRole.OrganizationOwner
  );

export default assignableRoles;
