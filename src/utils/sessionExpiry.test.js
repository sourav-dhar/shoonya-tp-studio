import axios from "axios";
import store from "../redux/store/store";
import constants from "../redux/constants";
import configs from "../config/config";
import {
  EXPIRED_FLAG,
  SESSION_EXPIRED_MESSAGE,
  consumeSessionExpiredNotice,
  handleUnauthorized,
  installSessionExpiryHandlers,
  isApiUrl,
} from "./sessionExpiry";

const API = configs.BASE_URL;

const signIn = () => {
  localStorage.setItem("shoonya_access_token", "stale-access");
  localStorage.setItem("shoonya_refresh_token", "stale-refresh");
  localStorage.setItem("email_id", "someone@example.test");
  localStorage.setItem("labelAll", "true");
  store.dispatch({
    type: constants.GET_LOGGED_IN_USER_DATA,
    payload: { id: 7, role: 1 },
  });
};

const unauthorized = (url) => ({
  status: 401,
  statusText: "Unauthorized",
  data: { code: "token_not_valid" },
  headers: {},
  config: { url },
});

describe("session expiry", () => {
  let redirect;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    store.dispatch({ type: "LOGOUT" });
    redirect = jest.fn();
  });

  describe("handleUnauthorized", () => {
    it("clears every session key, resets the store and sends the user to the landing page", () => {
      signIn();
      expect(store.getState().fetchLoggedInUserData.data).toEqual({ id: 7, role: 1 });

      const handled = handleUnauthorized(`${API}/projects/`, redirect);

      expect(handled).toBe(true);
      expect(localStorage.getItem("shoonya_access_token")).toBeNull();
      expect(localStorage.getItem("shoonya_refresh_token")).toBeNull();
      expect(localStorage.getItem("email_id")).toBeNull();
      expect(localStorage.getItem("labelAll")).toBeNull();
      expect(store.getState().fetchLoggedInUserData.data).toEqual([]);
      expect(redirect).toHaveBeenCalledTimes(1);
    });

    it("leaves a notice for the landing page, shown once", () => {
      signIn();
      handleUnauthorized(`${API}/projects/`, redirect);
      expect(sessionStorage.getItem(EXPIRED_FLAG)).toBe("1");
      expect(consumeSessionExpiredNotice()).toBe(SESSION_EXPIRED_MESSAGE);
      expect(consumeSessionExpiredNotice()).toBeNull();
    });

    it("does nothing when nobody is signed in, so a failed login cannot loop", () => {
      expect(handleUnauthorized(`${API}/projects/`, redirect)).toBe(false);
      expect(redirect).not.toHaveBeenCalled();
      expect(sessionStorage.getItem(EXPIRED_FLAG)).toBeNull();
    });

    it("ignores the sign-in, reset and invite calls themselves", () => {
      signIn();
      for (const path of [
        "/users/auth/jwt/create",
        "/users/auth/reset_password",
        "/users/auth/12/reset_password/",
        "/users/invite/ABC123/accept/",
      ]) {
        expect(handleUnauthorized(`${API}${path}`, redirect)).toBe(false);
      }
      expect(redirect).not.toHaveBeenCalled();
      expect(localStorage.getItem("shoonya_access_token")).toBe("stale-access");
    });

    it("ignores 401s from other hosts", () => {
      signIn();
      expect(handleUnauthorized("https://glossary-api.ai4bharat.org/x", redirect)).toBe(false);
      expect(redirect).not.toHaveBeenCalled();
    });

    it("handles a burst of 401s once", () => {
      signIn();
      handleUnauthorized(`${API}/a/`, redirect);
      handleUnauthorized(`${API}/b/`, redirect);
      handleUnauthorized(`${API}/c/`, redirect);
      expect(redirect).toHaveBeenCalledTimes(1);
    });
  });

  describe("isApiUrl", () => {
    it("matches the configured API only", () => {
      expect(isApiUrl(`${API}/projects/`)).toBe(true);
      expect(isApiUrl("https://example.org/projects/")).toBe(false);
      expect(isApiUrl(undefined)).toBe(false);
    });
  });

  describe("installed handlers", () => {
    it("catches a 401 from the default axios instance (the redux API layer)", async () => {
      signIn();
      const uninstall = installSessionExpiryHandlers({ redirect });
      const adapter = (config) =>
        Promise.reject(Object.assign(new Error("401"), { response: unauthorized(config.url), config }));
      await expect(axios.get(`${API}/projects/`, { adapter })).rejects.toBeDefined();
      expect(localStorage.getItem("shoonya_access_token")).toBeNull();
      expect(redirect).toHaveBeenCalledTimes(1);
      uninstall();
    });

    it("catches a 401 on an instance that never rejects (the Label Studio axios instance)", async () => {
      signIn();
      const instance = axios.create({ validateStatus: () => true });
      const uninstall = installSessionExpiryHandlers({ redirect, axiosInstances: [instance] });
      const adapter = (config) => Promise.resolve({ ...unauthorized(config.url), config });
      const response = await instance.get(`${API}/task/1`, { adapter });
      expect(response.status).toBe(401); // the caller still gets the response
      expect(localStorage.getItem("shoonya_access_token")).toBeNull();
      expect(redirect).toHaveBeenCalledTimes(1);
      uninstall();
    });

    it("leaves successful responses alone", async () => {
      signIn();
      const instance = axios.create({ validateStatus: () => true });
      const uninstall = installSessionExpiryHandlers({ redirect, axiosInstances: [instance] });
      const adapter = (config) => Promise.resolve({ status: 200, data: { ok: 1 }, headers: {}, config });
      const response = await instance.patch(`${API}/annotation/1/`, {}, { adapter });
      expect(response.data).toEqual({ ok: 1 });
      expect(localStorage.getItem("shoonya_access_token")).toBe("stale-access");
      expect(redirect).not.toHaveBeenCalled();
      uninstall();
    });

    it("catches a 401 from fetch and still returns the response to the caller", async () => {
      signIn();
      const original = global.fetch;
      const failing = jest.fn().mockResolvedValue({ status: 401, ok: false });
      global.fetch = failing;
      const uninstall = installSessionExpiryHandlers({ redirect });
      const response = await global.fetch(`${API}/workspaces/`, { method: "GET" });
      expect(response.status).toBe(401);
      expect(failing).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem("shoonya_access_token")).toBeNull();
      expect(redirect).toHaveBeenCalledTimes(1);
      uninstall();
      global.fetch = original;
    });

    it("does not treat a 401 from the login call as an expired session", async () => {
      signIn();
      const original = global.fetch;
      global.fetch = jest.fn().mockResolvedValue({ status: 401, ok: false });
      const uninstall = installSessionExpiryHandlers({ redirect });
      await global.fetch(`${API}/users/auth/jwt/create`, { method: "POST" });
      expect(redirect).not.toHaveBeenCalled();
      expect(localStorage.getItem("shoonya_access_token")).toBe("stale-access");
      uninstall();
      global.fetch = original;
    });

    it("does not log out on a 403", async () => {
      signIn();
      const instance = axios.create({ validateStatus: () => true });
      const uninstall = installSessionExpiryHandlers({ redirect, axiosInstances: [instance] });
      const adapter = (config) => Promise.resolve({ status: 403, data: {}, headers: {}, config });
      await instance.get(`${API}/task/1`, { adapter });
      expect(redirect).not.toHaveBeenCalled();
      uninstall();
    });
  });
});
