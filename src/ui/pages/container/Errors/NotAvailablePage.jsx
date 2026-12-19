import React from "react";
import { Link as RouterLink } from "react-router-dom";
import { Link } from "@mui/material";
import ErrorPage from "./ErrorPage";

// A page the signed-in role cannot open (D3). The server checks the role on every request as well.
const NotAvailablePage = () => (
  <ErrorPage
    title="Not available for your role"
    actions={
      <Link component={RouterLink} to="/projects">
        Go to your projects
      </Link>
    }
  >
    Your role cannot open this page. Ask your organisation owner if you need it.
  </ErrorPage>
);

export default NotAvailablePage;
