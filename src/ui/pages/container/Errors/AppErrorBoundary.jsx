import React from "react";
import PropTypes from "prop-types";
import { Link as RouterLink } from "react-router-dom";
import { Button, Link } from "@mui/material";
import ErrorPage from "./ErrorPage";

/**
 * Catches an error thrown while a page renders, so the header and the rest of the shell stay usable.
 * `resetKey` (the router's location key in Layout: it changes on every navigation, also to the same address) clears the
 * error when it changes, so leaving the broken page works, and so does "Go to your projects" when /projects threw.
 *
 * The page shows a fixed message: never the error's message, stack or component stack (they can hold names and
 * data). They go to the browser console only, where React already writes them; nothing is sent anywhere.
 */
class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("AppErrorBoundary", error, info && info.componentStack);
  }

  componentDidUpdate(prevProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <ErrorPage
        title="Something went wrong"
        actions={
          <>
            <Button variant="contained" onClick={() => window.location.reload()}>
              Reload
            </Button>
            <Link component={RouterLink} to="/projects">
              Go to your projects
            </Link>
          </>
        }
      >
        This page hit an error. Reload it or go back to your projects.
      </ErrorPage>
    );
  }
}

AppErrorBoundary.propTypes = {
  children: PropTypes.node,
  resetKey: PropTypes.string,
};

export default AppErrorBoundary;
