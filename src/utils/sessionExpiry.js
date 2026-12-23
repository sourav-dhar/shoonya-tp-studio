import axios from "axios";
import store from "../redux/store/store";
import Logout from "../redux/actions/UserManagement/Logout";
import configs from "../config/config";
import { forgetAdvice } from "./answerAdvice";

/**
 * What happens when the API says the session is no longer valid (a 401: the access token expired after a
 * day, was revoked, or the account was switched off). Nothing used to notice, so users were left on broken
 * pages with failing saves. Now any 401 from an authenticated call to our API ends the session the same way
 * "Log out" does and sends the user to the landing page, with a short notice.
 *
 * One place covers every kind of call the app makes: the redux API layer and other direct calls (the default
 * axios), the Label Studio axios instance, and raw fetch.
 */

export const EXPIRED_FLAG = "shoonya_session_expired";
export const SESSION_EXPIRED_MESSAGE = "Your session expired, please log in again.";

// Calls made before there is a session (sign-in, password reset, accepting an invite): a 401 there is a
// refused request, not an expired session, and must never trigger the redirect.
const PUBLIC_PATHS = [
  /\/users\/auth\/jwt\/create/,
  /\/users\/auth\/(?:[^/]+\/)?reset_password/,
  /\/users\/auth\/[^/]+\/login\//,
  /\/users\/invite\/[^/]+\/accept\//,
];

export const isApiUrl = (url) => {
  if (typeof url !== "string") return false;
  return [configs.BASE_URL, configs.BASE_URL_AUTO]
    .filter(Boolean)
    .some((base) => url.startsWith(base));
};

const isPublicCall = (url) => PUBLIC_PATHS.some((pattern) => pattern.test(url));

// The app uses a HashRouter, so changing the hash is the navigation. The route change unmounts the open page
// (and the Label Studio editor); the redux store was already reset by the Logout action.
export const goToLanding = () => {
  window.location.hash = "#/";
};

/**
 * Ends the session if there is one. Returns true when it did. Does nothing when nobody is signed in (so a
 * failed login or a burst of 401s cannot loop), for the public calls above, or for other hosts' 401s.
 */
export const handleUnauthorized = (url, redirect = goToLanding) => {
  if (!isApiUrl(url) || isPublicCall(url)) return false;
  // before the next line: a Log out in another tab has taken the token, and this tab still holds its advice
  forgetAdvice();
  if (!localStorage.getItem("shoonya_access_token")) return false;

  store.dispatch(Logout());
  localStorage.clear();
  try {
    sessionStorage.setItem(EXPIRED_FLAG, "1");
  } catch (error) {
    // Storage can be blocked; the redirect still happens, only the notice is lost.
  }
  redirect();
  return true;
};

/** The notice for the landing page, once: returns the message the first time after an expiry, else null. */
export const consumeSessionExpiredNotice = () => {
  try {
    if (sessionStorage.getItem(EXPIRED_FLAG) !== "1") return null;
    sessionStorage.removeItem(EXPIRED_FLAG);
    return SESSION_EXPIRED_MESSAGE;
  } catch (error) {
    return null;
  }
};

let installed = null;

/**
 * Installs the 401 handling on the default axios, on the given axios instances (those created with a
 * validateStatus that never rejects need the response hook) and on window.fetch. Returns an uninstall
 * function (used by tests). Calling it again while installed replaces the previous installation.
 */
export const installSessionExpiryHandlers = ({
  axiosInstances = [],
  redirect = goToLanding,
} = {}) => {
  if (installed) installed();

  const ejectors = [];
  const watch = (instance) => {
    const id = instance.interceptors.response.use(
      (response) => {
        if (response && response.status === 401) {
          handleUnauthorized(response.config && response.config.url, redirect);
        }
        return response;
      },
      (error) => {
        const response = error && error.response;
        if (response && response.status === 401) {
          handleUnauthorized(
            (response.config && response.config.url) || (error.config && error.config.url),
            redirect
          );
        }
        return Promise.reject(error);
      }
    );
    ejectors.push(() => instance.interceptors.response.eject(id));
  };
  [axios, ...axiosInstances].forEach(watch);

  const originalFetch = window.fetch;
  if (typeof originalFetch === "function") {
    window.fetch = function sessionAwareFetch(input, init) {
      return originalFetch.call(this, input, init).then((response) => {
        if (response && response.status === 401) {
          const url = typeof input === "string" ? input : input && input.url;
          handleUnauthorized(url, redirect);
        }
        return response;
      });
    };
    ejectors.push(() => {
      window.fetch = originalFetch;
    });
  }

  installed = () => {
    ejectors.forEach((eject) => eject());
    installed = null;
  };
  return installed;
};
