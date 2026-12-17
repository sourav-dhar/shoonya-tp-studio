import { Box, Button } from "@mui/material";
import tokens from "../../../theme/tokens";

/**
 * A map-key button: a swatch and a label inside a key frame, the same form as
 * the legend entries. The swatch is decorative (hidden from assistive tech), so
 * the accessible name is the label alone. Label is white on deep forest and the
 * frame is paper (or ochre for the primary call to action); the pairs are
 * declared in tokens.pairs.
 */
export default function KeyButton({
  children,
  onClick,
  swatch,
  swatchOutline,
  frame = tokens.color.paper,
  endIcon,
  large = false,
  sx,
}) {
  return (
    <Button
      type="button"
      onClick={onClick}
      endIcon={endIcon}
      sx={{
        minHeight: large ? 60 : 44,
        gap: tokens.space(1.5),
        paddingX: large ? tokens.space(3) : tokens.space(2),
        background: tokens.color.forestDeep,
        color: tokens.color.white,
        border: `${large ? 2 : 1.5}px solid ${frame}`,
        borderRadius: tokens.radius.sm,
        fontFamily: tokens.font.label,
        fontWeight: 700,
        fontSize: large ? "1.1875rem" : "1rem",
        textTransform: "none",
        boxShadow: "0 8px 20px rgba(0, 0, 0, 0.25)",
        "&:hover": { background: tokens.color.forest, borderColor: tokens.color.white },
        ...sx,
      }}
    >
      <Box
        component="span"
        aria-hidden="true"
        sx={{
          flexShrink: 0,
          width: large ? 20 : 16,
          height: large ? 20 : 16,
          borderRadius: "3px",
          background: swatch,
          border: `1.5px solid ${swatchOutline || swatch}`,
        }}
      />
      {children}
    </Button>
  );
}
