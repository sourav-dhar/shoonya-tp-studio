import { useId, useRef, useState } from "react";
import { Box, Button, Dialog, Link, Typography } from "@mui/material";
import OpenInNew from "@mui/icons-material/OpenInNew";
import tokens from "../../../theme/tokens";
import { getJoinContact } from "./joinContact";

const linkSx = {
  color: tokens.color.forest,
  fontWeight: 700,
  fontSize: "1rem",
};

const buttonSx = {
  color: tokens.color.forest,
  borderColor: tokens.color.forest,
  textTransform: "none",
};

const selectText = (node) => {
  const range = document.createRange();
  range.selectNodeContents(node);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
};

// The clipboard API exists only on secure (HTTPS) pages and may be refused; the
// older copy command then works on the selected address. If both fail the
// address stays selected, ready to be copied by hand.
const copyAddress = async (email, node) => {
  try {
    await navigator.clipboard.writeText(email);
    return true;
  } catch {
    selectText(node);
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    }
  }
};

const MESSAGES = {
  copied: "Address copied.",
  failed: "Could not copy. The address is selected, so copy it by hand.",
};

/**
 * The address to write to, as text, with three ways to use it: copy it, write in
 * Gmail, or hand it to the mail app (which does nothing for a visitor who has
 * none set up, hence the other two). The panel unmounts on close, so the copy
 * message starts empty each time.
 */
function ContactAddress({ email, href, gmailHref }) {
  const addressRef = useRef(null);
  const [status, setStatus] = useState(null);

  const copy = async () => {
    setStatus(null);
    const copied = await copyAddress(email, addressRef.current);
    setStatus(copied ? "copied" : "failed");
  };

  return (
    <>
      <Box
        sx={{
          marginTop: tokens.space(2),
          padding: tokens.space(1.5),
          border: `1.5px solid ${tokens.color.forest}`,
          borderRadius: tokens.radius.sm,
        }}
      >
        <Typography
          ref={addressRef}
          sx={{
            fontSize: "1.125rem",
            fontWeight: 700,
            overflowWrap: "anywhere",
            userSelect: "all",
          }}
        >
          {email}
        </Typography>
        <Button
          type="button"
          onClick={copy}
          variant="outlined"
          sx={{ ...buttonSx, marginTop: tokens.space(1) }}
        >
          Copy address
        </Button>
        <Typography
          role="status"
          sx={{
            fontSize: "0.9375rem",
            "&:not(:empty)": { marginTop: tokens.space(1) },
          }}
        >
          {MESSAGES[status]}
        </Typography>
      </Box>
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          columnGap: tokens.space(3),
          rowGap: tokens.space(1),
          marginTop: tokens.space(2),
        }}
      >
        <Link
          href={gmailHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Open in Gmail (opens in a new tab)"
          underline="always"
          sx={linkSx}
        >
          Open in Gmail
          <OpenInNew
            aria-hidden="true"
            sx={{ fontSize: "1rem", marginLeft: "4px", verticalAlign: "-2px" }}
          />
        </Link>
        <Link href={href} underline="always" sx={linkSx}>
          Open in mail app
        </Link>
      </Box>
    </>
  );
}

/**
 * Explains that sign-up is by invitation. The address and its links appear only
 * when one is configured at build time, so no address is ever hard-coded.
 */
export default function JoinPanel({ open, onClose }) {
  const headingId = useId();
  const contact = getJoinContact();
  const { email } = contact;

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
        {email
          ? "Shoonya is open by invitation only. Tell the project team which language or Bengali dialect you know, and they will invite you to work on it."
          : "Shoonya is open by invitation only. Ask the person who invited you, or the project owner, to add you to your language or Bengali dialect."}
      </Typography>
      {email ? (
        <ContactAddress {...contact} />
      ) : (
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
          justifyContent: "flex-end",
          marginTop: tokens.space(3),
        }}
      >
        <Button type="button" onClick={onClose} variant="outlined" sx={buttonSx}>
          Close
        </Button>
      </Box>
    </Dialog>
  );
}
