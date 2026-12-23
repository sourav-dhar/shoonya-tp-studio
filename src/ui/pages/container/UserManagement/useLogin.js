import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import LoginAPI from "../../../../redux/actions/api/UserManagement/Login";
import FetchLoggedInUserDataAPI from "../../../../redux/actions/api/UserManagement/FetchLoggedInUserData";
import APITransport from "../../../../redux/actions/apitransport/apitransport";
import { forgetAdvice } from "../../../../utils/answerAdvice";

export const FALLBACK_MESSAGE =
  "Could not sign in. Check your details and try again.";
export const CONNECTION_MESSAGE =
  "Could not reach the server. Check your connection and try again.";

const CLOSED_SNACKBAR = { open: false, message: "", variant: "success" };

// The response body is read separately so a non-JSON failure page (a 502, say)
// still produces the fallback message instead of looking like a lost connection.
const readBody = async (res) => {
  try {
    return await res.json();
  } catch (error) {
    return {};
  }
};

/**
 * Login logic shared by the login sheet. Posts the credentials, stores the
 * tokens, loads the logged-in user, and goes to /projects once that user is
 * present and both tokens exist.
 */
const useLogin = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const loggedInUserData = useSelector(
    (state) => state.fetchLoggedInUserData.data
  );
  const [credentials, setCredentials] = useState({ email: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [snackbar, setSnackbar] = useState(CLOSED_SNACKBAR);
  // State updates are batched, so a ref is what actually blocks a second
  // submit that arrives before the first render with `submitting` set.
  const inFlight = useRef(false);

  useEffect(() => {
    const accessToken = localStorage.getItem("shoonya_access_token");
    const refreshToken = localStorage.getItem("shoonya_refresh_token");
    if (loggedInUserData && accessToken && refreshToken) {
      navigate("/projects");
    }
  }, [loggedInUserData]); // eslint-disable-line react-hooks/exhaustive-deps

  const setField = useCallback((name, value) => {
    setCredentials((prev) => ({ ...prev, [name]: value }));
  }, []);

  const toggleShowPassword = useCallback(() => {
    setShowPassword((prev) => !prev);
  }, []);

  const closeSnackbar = useCallback(() => {
    // Only `open` changes, so the alert keeps its text and colour while the
    // snackbar's exit transition plays instead of flashing an empty green box.
    setSnackbar((prev) => ({ ...prev, open: false }));
  }, []);

  const showError = (message) =>
    setSnackbar({ open: true, message, variant: "error" });

  const submit = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);

    const email = credentials.email.trim().toLowerCase();
    const apiObj = new LoginAPI(email, credentials.password);
    try {
      const res = await fetch(apiObj.apiEndPoint(), {
        method: "POST",
        body: JSON.stringify(apiObj.getBody()),
        headers: apiObj.getHeaders().headers,
      });
      const body = await readBody(res);
      // A 2xx without both tokens (unreadable or incomplete body) is a failed
      // sign-in: nothing is written, so no "undefined" token can be stored.
      if (res.ok && body?.access && body?.refresh) {
        // whatever the last session at this tab was told is not for this one
        forgetAdvice();
        localStorage.setItem("shoonya_access_token", body.access);
        localStorage.setItem("shoonya_refresh_token", body.refresh);
        localStorage.setItem("email_id", email);
        localStorage.setItem(
          "userCustomTranscriptionSettings",
          JSON.stringify({})
        );
        dispatch(APITransport(new FetchLoggedInUserDataAPI("me")));
      } else {
        showError(body?.message || FALLBACK_MESSAGE);
      }
    } catch (error) {
      showError(CONNECTION_MESSAGE);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  return {
    credentials,
    setField,
    showPassword,
    toggleShowPassword,
    submit,
    submitting,
    snackbar,
    closeSnackbar,
  };
};

export default useLogin;
