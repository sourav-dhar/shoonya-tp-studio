import { Box, Button, Typography } from "@mui/material";
import tokens from "../../../theme/tokens";

/** Top bar of the sheet: product name on the left, the map-key Log in button on the right. */
export default function Masthead({ onLogin, sx }) {
  return (
    <Box
      component="header"
      sx={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        zIndex: 3,
        ...sx,
      }}
    >
      <Box
        sx={{
          boxSizing: "border-box",
          maxWidth: 1360,
          marginX: "auto",
          paddingX: { xs: 2, md: 6 },
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: tokens.space(2),
          paddingTop: { xs: tokens.space(2), md: tokens.space(3) },
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "baseline",
            gap: tokens.space(1.5),
          }}
        >
          <Typography
            component="p"
            sx={{
              fontFamily: tokens.font.display,
              fontWeight: 800,
              fontSize: "1.5rem",
              letterSpacing: "-0.01em",
              lineHeight: 1,
              color: tokens.color.white,
            }}
          >
            Shoonya
          </Typography>
          <Typography
            component="p"
            sx={{
              display: { xs: "none", sm: "block" },
              fontFamily: tokens.font.label,
              fontWeight: 600,
              fontSize: "0.75rem",
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: tokens.color.ochre,
            }}
          >
            Tripura language sheet
          </Typography>
        </Box>
        <Button
          type="button"
          onClick={onLogin}
          sx={{
            minHeight: 44,
            paddingX: tokens.space(3),
            background: tokens.color.paper,
            color: tokens.color.ink,
            borderRadius: tokens.radius.md,
            fontFamily: tokens.font.label,
            fontWeight: 700,
            fontSize: "1rem",
            textTransform: "none",
            "&:hover": { background: tokens.color.white },
          }}
        >
          Log in
        </Button>
      </Box>
    </Box>
  );
}
