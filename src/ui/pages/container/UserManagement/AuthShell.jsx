import { Box, Link, ThemeProvider, Typography } from "@mui/material";
import themeDefault from "../../../theme/theme";
import tokens from "../../../theme/tokens";
import ContourField from "../Landing/ContourField";
import useSheetScrollbars from "../Landing/useSheetScrollbars";

/**
 * Props for a field's helper text: while the field is in error the message is a
 * live region (role="alert"), so it is announced when it appears. MUI already
 * links the helper text to the input through aria-describedby.
 */
export const alertWhen = (isError) => (isError ? { role: "alert" } : undefined);

/**
 * Shared frame for the auth pages (forgot password, confirm password, sign up):
 * the landing page's forest sheet with contour rings, the product name linking
 * back to the landing page, and a paper card (the page's `main`) holding the
 * `h1` title, an optional subtitle and the form passed as children.
 */
export default function AuthShell({ title, subtitle, children }) {
  useSheetScrollbars();
  return (
    <ThemeProvider theme={themeDefault}>
      <Box
        sx={{
          // Positioned so ContourField (absolutely positioned) has a parent to fill.
          // Not clipped: the contour wrapper below clips the rings, and real
          // overflow from the content must stay measurable.
          position: "relative",
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          background: tokens.color.forest,
          color: tokens.color.white,
        }}
      >
        <Box
          aria-hidden="true"
          sx={{
            position: "absolute",
            inset: 0,
            overflow: "hidden",
            pointerEvents: "none",
          }}
        >
          <ContourField />
        </Box>

        <Box
          component="header"
          sx={{
            position: "relative",
            zIndex: 1,
            boxSizing: "border-box",
            width: "100%",
            maxWidth: 1360,
            marginX: "auto",
            paddingX: { xs: 2, md: 6 },
            paddingTop: { xs: tokens.space(2), md: tokens.space(3) },
          }}
        >
          <Link
            href="#/"
            underline="none"
            sx={{
              display: "inline-block",
              fontFamily: tokens.font.display,
              fontWeight: 800,
              fontSize: "1.5rem",
              letterSpacing: "-0.01em",
              lineHeight: 1,
              color: tokens.color.white,
              "&:hover": { textDecoration: "underline" },
            }}
          >
            Shoonya
          </Link>
        </Box>

        <Box
          sx={{
            position: "relative",
            zIndex: 1,
            flexGrow: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxSizing: "border-box",
            padding: { xs: tokens.space(2), md: tokens.space(6) },
          }}
        >
          <Box
            component="main"
            sx={{
              boxSizing: "border-box",
              width: "100%",
              maxWidth: "30rem",
              padding: { xs: tokens.space(3), sm: tokens.space(5) },
              background: tokens.color.paper,
              color: tokens.color.ink,
              borderRadius: tokens.radius.md,
              // Offset and blur, not a hard block shadow.
              boxShadow: "0 16px 40px rgba(0, 0, 0, 0.3)",
              // Same button as the landing page's login sheet, with a 48px touch target.
              "& .MuiButton-root": {
                minHeight: 48,
                borderRadius: tokens.radius.md,
                textTransform: "none",
                fontFamily: tokens.font.label,
                fontWeight: 700,
                fontSize: "1rem",
              },
              "& .MuiLink-root": {
                color: tokens.color.forest,
                textDecoration: "underline",
              },
            }}
          >
            <Typography
              component="h1"
              sx={{
                fontFamily: tokens.font.display,
                fontWeight: 800,
                fontSize: "clamp(1.75rem, 1.25rem + 2vw, 2.25rem)",
                lineHeight: 1.1,
                letterSpacing: "-0.02em",
                overflowWrap: "anywhere",
              }}
            >
              {title}
            </Typography>
            {subtitle && (
              <Typography
                component="p"
                sx={{ marginTop: tokens.space(1.5), fontSize: "1rem", lineHeight: 1.5 }}
              >
                {subtitle}
              </Typography>
            )}
            <Box sx={{ marginTop: tokens.space(3) }}>{children}</Box>
          </Box>
        </Box>
      </Box>
    </ThemeProvider>
  );
}
