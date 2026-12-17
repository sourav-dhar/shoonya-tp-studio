import { createTheme } from "@material-ui/core/styles";
import { tokens } from "./tokens";

// Theme (MUI 4 createTheme, formerly createMuiTheme) for components not yet migrated.
export function createLegacyTheme() {
  return createTheme({
    palette: {
      primary: {
        light: tokens.color.contour,
        main: tokens.color.forest,
        dark: tokens.color.forestDeep,
        contrastText: tokens.color.white,
      },
      error: { main: tokens.field.error },
      background: { default: tokens.color.paper },
    },
    overrides: {
      // Legacy ButtonBase also resets the outline; restore the focus ring.
      MuiButtonBase: {
        root: {
          "&.Mui-focusVisible.Mui-focusVisible": { ...tokens.focusRing },
        },
      },
    },
    typography: {
      fontFamily: tokens.font.body,
      h1: { fontFamily: tokens.font.display },
      h2: { fontFamily: tokens.font.display },
      h3: { fontFamily: tokens.font.display },
      h4: { fontFamily: tokens.font.display },
      h5: { fontFamily: tokens.font.display },
      h6: { fontFamily: tokens.font.display },
    },
  });
}

export default createLegacyTheme;
