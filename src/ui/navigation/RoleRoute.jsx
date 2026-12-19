import React from "react";
import PropTypes from "prop-types";
import { useSelector } from "react-redux";
import { useLocation } from "react-router-dom";
import { rolesFor } from "./routeAccess";
import PageLoader from "../pages/component/common/PageLoader";
import NotAvailablePage from "../pages/container/Errors/NotAvailablePage";

const isRole = (role) => Number.isInteger(role) && role >= 1 && role <= 6;

/**
 * Renders `children` only for a role the route allows (D3). `roles` defaults to the access table's row for the
 * current address; an address no row matches is open to every signed-in role.
 *
 * - Role not known yet (`me` has not answered: the store starts with `data: []` and nothing is rehydrated, K-44):
 *   "Checking access", never "Not available". `Header` (inside `Layout`) fetches `me`, so this belongs inside Layout.
 * - Role not allowed: `NotAvailablePage`. The children are not rendered, so the page's own requests are not made.
 *
 * This is a convenience, not a security control: the backend checks the role on every request (D3).
 */
const RoleRoute = ({ roles, children }) => {
  const { pathname } = useLocation();
  const role = useSelector((state) => state?.fetchLoggedInUserData?.data?.role);
  const allowed = roles === undefined ? rolesFor(pathname) : roles;
  if (allowed === null) return children;
  if (!isRole(role)) return <PageLoader label="Checking access" />;
  return allowed.includes(role) ? children : <NotAvailablePage />;
};

RoleRoute.propTypes = {
  roles: PropTypes.arrayOf(PropTypes.number),
  children: PropTypes.node,
};

export default RoleRoute;
