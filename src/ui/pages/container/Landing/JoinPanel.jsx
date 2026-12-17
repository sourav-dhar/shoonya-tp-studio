import { useId } from "react";
import { Box, Button, Dialog, Link, Typography } from "@mui/material";
import tokens from "../../../theme/tokens";
import { getJoinContact } from "./joinContact";

/**
 * Explains that sign-up is by invitation. The email link appears only when an
 * address is configured at build time, so no address is ever hard-coded.
 */
export default function JoinPanel({ open, onClose }) {
  const headingId = useId();
  const { href } = getJoinContact();

  return (
    <Dialog
      open={open}
      onClose={onClose}
      aria-labelledby={headingId}
      fullWidth
      maxWidth="xs"
      PaperProps={{
        sx: {
          // The global Dialog paper has a 360px min-width that would clip the
          // panel on a 360px phone (and worse on 320px), so it is reset here.
          minWidth: 0,
          boxSizing: "border-box",
          background: tokens.color.paper,
          color: tokens.color.ink,
          borderRadius: tokens.radius.md,
          padding: tokens.space(3),
        },
      }}
    >
      <Typography
        id={headingId}
        component="h2"
        sx={{
          fontFamily: tokens.font.display,
          fontWeight: 700,
          fontSize: "1.75rem",
          lineHeight: 1.1,
        }}
      >
        Join a language
      </Typography>
      <Typography sx={{ marginTop: tokens.space(2), fontSize: "1rem" }}>
        {href
          ? "Shoonya is open by invitation only. Tell the project team which language you read and write, and they will invite you to work on it."
          : "Shoonya is open by invitation only. Ask the person who invited you, or the project owner, to add you to the language you read and write."}
      </Typography>
      {!href && (
        <Typography
          sx={{
            marginTop: tokens.space(1.5),
            fontSize: "0.9375rem",
            color: tokens.color.ink,
          }}
        >
          The contact address for new volunteers is not set up yet.
        </Typography>
      )}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: tokens.space(2),
          marginTop: tokens.space(3),
        }}
      >
        {href && (
          <Link
            href={href}
            underline="always"
            sx={{
              color: tokens.color.forest,
              fontWeight: 700,
              fontSize: "1rem",
            }}
          >
            Email us to join
          </Link>
        )}
        <Button
          type="button"
          onClick={onClose}
          variant="outlined"
          sx={{
            marginLeft: "auto",
            color: tokens.color.forest,
            borderColor: tokens.color.forest,
            textTransform: "none",
          }}
        >
          Close
        </Button>
      </Box>
    </Dialog>
  );
}
