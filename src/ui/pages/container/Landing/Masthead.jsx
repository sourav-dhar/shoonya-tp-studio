import { Box } from "@mui/material";
import tokens from "../../../theme/tokens";
import { lineButton } from "./buttons";

/** Top bar, drawn over the map: the product name on the left, Log in on the right. */
export default function Masthead({ onLogin }) {
  return (
    <Box component="header" sx={{ position: "absolute", top: 0, left: 0, right: 0, zIndex: 3 }}>
      <Box
        sx={{
          boxSizing: "border-box",
          maxWidth: 1360,
          marginX: "auto",
          paddingX: { xs: 2, md: 6 },
          paddingTop: { xs: tokens.space(2), md: tokens.space(3) },
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: tokens.space(2),
        }}
      >
        <Box
          component="p"
          sx={{
            margin: 0,
            fontFamily: tokens.font.display,
            fontWeight: 800,
            fontSize: "1.5rem",
            letterSpacing: "-0.01em",
            lineHeight: 1,
            color: tokens.color.white,
          }}
        >
          Shoonya
        </Box>
        <Box component="button" type="button" onClick={onLogin} sx={lineButton}>
          Log in
        </Box>
      </Box>
    </Box>
  );
}
