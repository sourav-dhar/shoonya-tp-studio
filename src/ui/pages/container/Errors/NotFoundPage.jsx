import React from "react";
import { Link as RouterLink } from "react-router-dom";
import { Link } from "@mui/material";
import ErrorPage from "./ErrorPage";
import { authenticateUser } from "../../../../utils/utils";

// An address the app does not know. Signed in: back to the projects. Signed out: to the start page (it must not
// send the person through the sign-in redirect, so it never reads the signed-in user).
const NotFoundPage = () => {
  const signedIn = authenticateUser();
  return (
    <ErrorPage
      title="Page not found"
      actions={
        <Link component={RouterLink} to={signedIn ? "/projects" : "/"}>
          {signedIn ? "Go to your projects" : "Go to the start page"}
        </Link>
      }
    >
      There is no page at this address.
    </ErrorPage>
  );
};

export default NotFoundPage;
