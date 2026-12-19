import { createTheme } from "@mui/material/styles";
import Card from "../../assets/Card.svg";
import { tokens } from "./tokens";

// The options are exported so tests can read the overrides as written (theme.test.js); the app uses the created theme.
export const themeOptions = {
  palette: {
    primary: {
      light: tokens.color.contour,
      main: tokens.color.forest,
      dark: tokens.color.forestDeep,
      contrastText: tokens.color.white,
    },
    secondary: {
      light: tokens.color.white,
      main: tokens.color.white,
      dark: tokens.color.white,
      contrastText: tokens.legacy.black,
    },
    // MUI's default error red (#d32f2f) is 4.48:1 on paper; field labels,
    // helper text and borders in error all draw from this.
    error: { main: tokens.field.error },
    background: {
      default: tokens.color.paper,
    },
  },
  typography: {
    fontFamily: tokens.font.body,
    fontWeight: "400",
    h1: {
      fontSize: "3.125rem",
      fontFamily: tokens.font.display,
      fontWeight: "300",
      "@media (max-width:550px)": {
        fontSize: "2rem",
      },
    },
    h2: {
      fontSize: "2.5rem",
      fontFamily: tokens.font.display,
      fontWeight: "300",
      "@media (max-width:550px)": {
        fontSize: "1.5rem",
      },
    },
    h3: {
      fontSize: "1.6875rem",
      fontFamily: tokens.font.display,
      fontWeight: "300",
      letterSpacing: "0px",
      "@media (max-width:550px)": {
        fontSize: "1.3rem",
      },
    },
    h4: {
      fontSize: "1.5rem",
      fontFamily: tokens.font.display,
      fontWeight: "300",
      "@media (max-width:550px)": {
        fontSize: "0.9rem",
      },
    },
    h5: {
      fontSize: "1.3125rem",
      fontFamily: tokens.font.display,
      fontWeight: "300",
      "@media (max-width:550px)": {
        fontSize: "1rem",
      },
    },
    h6: {
      fontSize: "1.125rem",
      fontFamily: tokens.font.display,
      fontWeight: "300",
      paddingTop: "4px",
      "@media (max-width:550px)": {
        fontSize: "1rem",
      },
    },
    body1: {
      fontSize: "1.25rem",
      fontFamily: tokens.font.body,
      fontWeight: "400",
    },
    body2: {
      fontSize: "0.875rem",
      fontFamily: tokens.font.body,
      fontWeight: "400",
      color: tokens.legacy.body2,
      lineHeight: "22px",
    },
    caption: {
      fontSize: "0.75rem",
      fontFamily: tokens.font.body,
      fontWeight: "400",
      color: tokens.legacy.caption,
    },
    subtitle1: {
      fontSize: "1.125rem",
      fontFamily: tokens.font.body,
      fontWeight: "400",
      "@media (max-width:550px)": {
        fontSize: ".9rem",
      },
    },
    subtitle2: {
      fontSize: "1rem",
      fontFamily: tokens.font.display,
      fontWeight: "300",
      "@media (max-width:550px)": {
        fontSize: ".7rem",
      },
    },
  },
  components: {
    // Form-field contrast: MUI's default 23% black border and 42% black
    // placeholder fail WCAG 1.4.11 and 1.4.3. Colours only; hover, focused and
    // error borders come from MUI's more specific state rules and still win.
    MuiOutlinedInput: {
      styleOverrides: {
        notchedOutline: { borderColor: tokens.field.border },
      },
    },
    MuiInputBase: {
      styleOverrides: {
        input: {
          "&::placeholder": { color: tokens.field.placeholder, opacity: 1 },
        },
      },
    },
    // MUI's ButtonBase resets outline to 0 and Button sets its own focus
    // shadow, both injected after index.css, so the keyboard focus ring is
    // restored here for every button-like control. The class is doubled to
    // out-rank Button's own .Mui-focusVisible shadow whatever the injection order.
    MuiButtonBase: {
      styleOverrides: {
        root: {
          "&.Mui-focusVisible.Mui-focusVisible": { ...tokens.focusRing },
        },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: {
          "&:nth-child(odd)": {
            backgroundColor: tokens.legacy.zebraOdd,
          },
          "&:nth-child(even)": {
            backgroundColor: tokens.legacy.zebraEven,
          },
          "&.MuiTableRow-hover:hover:nth-of-type(odd)": {
            backgroundColor: tokens.legacy.zebraOdd,
          },
          "&.MuiTableRow-hover:hover:nth-of-type(even)": {
            backgroundColor: tokens.legacy.zebraEven,
          },
          "&.MuiTableRow-footer": {
            backgroundColor: tokens.color.white,
          },
        },
      },
    },
    MuiMenu: {
      styleOverrides: {
        list: {
          minWidth: "210px",
        },
      },
    },
    MuiMenuItem: {
      styleOverrides: {
        root: {
          fontSize: "0.875rem",
          "@media (max-width:670px)": {
            fontSize: "0.875rem",
          },
        },
      },
    },
    MuiList: {
      styleOverrides: {
        root: {
          fontFamily: tokens.font.body,
        },
        padding: {
          "@media (max-width:670px)": {
            padding: "0px",
            paddingLeft: "9px",
          },
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        head: {
          padding: ".6rem .5rem .6rem 1.5rem",
          backgroundColor: tokens.legacy.tableHeadImportant,
          marginLeft: "25px",
          letterSpacing: "0.74",
          fontWeight: "bold",
          minHeight: "700px",
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          boxShadow: "none !important",
          borderRadius: 0,
          border: tokens.legacy.paperBorderRule,
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: { minWidth: "360px", minHeight: "116px" },
      },
    },
    MuiAvatar: {
      styleOverrides: {
        root: {
          backgroundColor: tokens.color.forestDeep,
          color: tokens.color.white,
        }
      }
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          borderRadius: "5%"
        }
      }
    },
    MuiAppBar: {
      styleOverrides: {
        root: {
          boxSizing: "border-box",
          margin: "-1px",
          padding: "0px",
          backgroundImage: tokens.legacy.appBarGradient,
        },
      },
    },
    MuiToolbar: {
      styleOverrides: {
        root: {
          padding: 0,
        },
      },
    },
    MuiFormControlLabel: {
      styleOverrides: {
        root: {
          height: "36px",
        },
        label: {
          fontFamily: tokens.font.body,
          fontSize: "0.875rem",
          "@media (max-width:640px)": {
            fontSize: "10px",
          },
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          minWidth: "25",
          borderRadius: "none",
          textTransform: "none",
        },
        sizeLarge: {
          height: "40px",
          borderRadius: "20px",
        },
        sizeMedium: {
          height: "40px",
          borderRadius: "20px",
        },
        sizeSmall: {
          height: "30px",
          borderRadius: "20px",
        },
      },
    },
    MuiTabs: {
      styleOverrides: {
        indicator: {
          backgroundColor: tokens.legacy.tabIndicator,
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          width: "auto",
          fontSize: "18px",
          fontWeight: "600",
          letterSpacing: "0px",
          fontFamily: tokens.font.body,
          padding: "0",
          textTransform: "none",
          marginRight: "28px",
          opacity: 1,
          color: tokens.legacy.tabText,
          "&.Mui-selected": {
            color: tokens.legacy.tabText,
          },
          "@media (min-width:600px)": {
            minWidth: "auto",
          },
          "@media (max-width:600px)": {
            marginRight: "20px",
            minWidth: "auto",
          },
          "@media (max-width:550px)": {
            fontSize: "1rem",
          },
        },
        textColorInherit: {
          color: tokens.legacy.tabText,
          opacity: 1,
          "&.Mui-selected": {
            fontWeight: "bold",
          },
        },
      },
    },
    MuiSelect: {
      styleOverrides: {
        select: {
          fontSize: "0.875rem",
        }
      }
    },
    MuiInputLabel: {
      styleOverrides: {
        sizeSmall: {
          fontSize: "0.875rem",
        }
      }
    },
    MuiAutocomplete: {
      styleOverrides: {
        inputRoot: {
          fontSize: "0.875rem",
        }
      }
    }
  },
};

const themeDefault = createTheme(themeOptions);

themeDefault.container = {
  backgroundImage: `url(${Card})`,
};

themeDefault.typography.lightText = {
  fontSize: "0.75rem",
  fontFamily: tokens.font.body,
  fontWeight: "400",
  color: tokens.legacy.onDarkMuted,
};

export default themeDefault;
