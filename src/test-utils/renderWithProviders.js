import { render } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "@mui/material";
import store from "../redux/store/store";
import themeDefault from "../ui/theme/theme";

/**
 * Renders `ui` inside the app's Redux store, a MemoryRouter and the default MUI theme.
 */
const renderWithProviders = (ui, { route = "/" } = {}) =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[route]}>
        <ThemeProvider theme={themeDefault}>{ui}</ThemeProvider>
      </MemoryRouter>
    </Provider>
  );

export default renderWithProviders;
