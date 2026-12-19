import themeDefault from './theme';
import { createTheme } from "@mui/material/styles";
import { tokens } from './tokens';

// What the tables' own theme adds to (or, for MuiButton, replaces in) the global theme. Exported so tests can read the
// overrides as written (theme.test.js). MuiButton replaces the global block wholesale, so the size rules of the global
// theme (40 px and 20 px corners) do not reach the buttons inside these screens (K-130).
export const tableComponents = {
  MuiButton: {
    styleOverrides: {
      root: {
        minWidth: "25",
        borderRadius: "none",
        textTransform: "none",
      },
    },
  },
  MuiPopover: {
    styleOverrides: {
      paper: {
        maxHeight: "30%",
      },
    },
  },
  MUIDataTableFilter: {
    styleOverrides: {
      root: {
        backgroundColor: tokens.color.white,
        width: "80%",
        fontFamily: tokens.font.body,
      },
      checkboxFormControl: {
        minWidth: "120px",
      },
    },
  },
  MuiFormControl: {
    styleOverrides: {
      root: {
        padding: "24px",
      },
    },
  },
};

const tableTheme = createTheme({
  ...themeDefault,
  components: {
    ...themeDefault.components,
    ...tableComponents,
  },
});

export default tableTheme;
