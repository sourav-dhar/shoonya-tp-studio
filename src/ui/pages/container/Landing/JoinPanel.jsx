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
        Shoonya is open by invitation only. Tell the project team which
        language you read and write, and they will invite you to work on it.
      </Typography>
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
