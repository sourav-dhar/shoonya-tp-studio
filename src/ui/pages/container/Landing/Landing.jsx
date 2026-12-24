import { useEffect, useRef, useState } from "react";
import { Box, Link, ThemeProvider } from "@mui/material";
import themeDefault from "../../../theme/theme";
import tokens from "../../../theme/tokens";
import Atlas from "./Atlas";
import JoinPanel from "./JoinPanel";
import LoginSheet from "./LoginSheet";
import CustomizedSnackbars from "../../component/common/Snackbar";
import { consumeSessionExpiredNotice } from "../../../../utils/sessionExpiry";
import Masthead from "./Masthead";
import TakePart from "./TakePart";
import useLayoutSize from "./useLayoutSize";
import useSheetScrollbars from "./useSheetScrollbars";

const UPSTREAM_URL = "https://github.com/AI4Bharat/Shoonya";

/**
 * The landing page at `/`: one map of Tripura's languages with one card beside it, how to take part, and the log in
 * sheet and the join panel hanging off it. It is the only host of LoginSheet, so the "already logged in, go to
 * /projects" redirect in useLogin lives here.
 */
export default function Landing() {
  useSheetScrollbars();
  // A 1rem box, watched so that a change of the visitor's text size lays the page out again.
  const probeRef = useRef(null);
  const size = useLayoutSize(probeRef);
  const [loginOpen, setLoginOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  // Set when an expired session sent the visitor back here (see utils/sessionExpiry.js).
  const [expiredNotice, setExpiredNotice] = useState({ open: false, message: "" });
  useEffect(() => {
    const message = consumeSessionExpiredNotice();
    if (message) setExpiredNotice({ open: true, message });
  }, []);
  const join = () => setJoinOpen(true);

  return (
    <ThemeProvider theme={themeDefault}>
      <Box
        sx={{
          position: "relative",
          background: tokens.color.forest,
          color: tokens.color.paper,
          fontFamily: tokens.font.body,
          lineHeight: 1.5,
        }}
      >
        <Box ref={probeRef} aria-hidden="true" sx={{ position: "absolute", width: "1rem", height: "1rem", visibility: "hidden" }} />
        <Masthead onLogin={() => setLoginOpen(true)} />
        <Box component="main">
          <Atlas onJoin={join} size={size} />
          <TakePart onJoin={join} wide={size !== "narrow"} />
        </Box>

        <Box component="footer" sx={{ borderTop: `1px solid ${tokens.color.contour}99`, padding: "28px 0 40px" }}>
          <Box
            sx={{
              boxSizing: "border-box",
              maxWidth: 1360,
              marginX: "auto",
              paddingX: { xs: 2, md: 6 },
              display: "flex",
              flexWrap: "wrap",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: "16px 64px",
              fontSize: "0.875rem",
            }}
          >
            <Box component="p" sx={{ margin: 0, maxWidth: "72ch" }}>
              Percentages are each mother tongue’s share of the state’s people in the 2011 Census, which does not count
              the Bengali dialects separately. The other languages have no separate figure here. Map made with Natural
              Earth.
            </Box>
            <Link
              href={UPSTREAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              underline="always"
              sx={{ color: tokens.color.paper, textDecorationColor: "currentColor" }}
            >
              Built on Shoonya by AI4Bharat
            </Link>
          </Box>
        </Box>

        <LoginSheet open={loginOpen} onClose={() => setLoginOpen(false)} />
        <JoinPanel open={joinOpen} onClose={() => setJoinOpen(false)} />
        <CustomizedSnackbars
          open={expiredNotice.open}
          handleClose={() =>
            setExpiredNotice((current) => ({ ...current, open: false }))
          }
          anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
          variant="info"
          message={expiredNotice.message}
        />
      </Box>
    </ThemeProvider>
  );
}
