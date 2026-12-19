import { render } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { ThemeProvider } from "@mui/material";
import { makeStore } from "../redux/store/store";
import themeDefault from "../ui/theme/theme";
import { userForRole } from "./users";

// Writes the router's current location into a ref and renders nothing.
const LocationSpy = ({ locationRef }) => {
  const { pathname, search } = useLocation();
  locationRef.current = { pathname, search };
  return null;
};

/**
 * Renders `ui` inside a fresh Redux store (the app's reducer and middleware), a MemoryRouter and the default MUI theme.
 *
 * - `route`: the start location, or an array of history entries (the last is current).
 * - `path`: wraps `ui` in `<Routes><Route path={path} element={ui} /></Routes>` so `useParams` works.
 * - `role` (1 to 6): the signed-in user is that role's captured `me` body; `user` is merged over it (or stands alone).
 * - `preloadedState`: other slices of the store; the signed-in user from `role` or `user` wins over it.
 *
 * Returns the Testing Library result plus `store` and `getLocation()` (`{ pathname, search }` of the router now).
 */
const renderWithProviders = (ui, { route = "/", path, role, user, preloadedState = {} } = {}) => {
  const entries = Array.isArray(route) ? route : [route];
  const loggedIn = role !== undefined ? { ...userForRole(role), ...user } : user;
  const state = loggedIn
    ? { ...preloadedState, fetchLoggedInUserData: { ...preloadedState.fetchLoggedInUserData, data: loggedIn } }
    : preloadedState;
  const store = makeStore(state);
  const locationRef = { current: { pathname: entries[entries.length - 1], search: "" } };
  const body = path ? (
    <Routes>
      <Route path={path} element={ui} />
    </Routes>
  ) : (
    ui
  );
  const result = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
        <LocationSpy locationRef={locationRef} />
        <ThemeProvider theme={themeDefault}>{body}</ThemeProvider>
      </MemoryRouter>
    </Provider>
  );
  return { ...result, store, getLocation: () => ({ ...locationRef.current }) };
};

export default renderWithProviders;
