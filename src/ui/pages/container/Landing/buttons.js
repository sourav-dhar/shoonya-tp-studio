import tokens from "../../../theme/tokens";

// The two buttons of the landing page: the ochre call to act, and the outlined one.
const base = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "8px",
  boxSizing: "border-box",
  minHeight: 44,
  margin: 0,
  border: 0,
  borderRadius: tokens.radius.sm,
  fontFamily: tokens.font.label,
  fontWeight: 700,
  fontSize: "1rem",
  lineHeight: 1.2,
  cursor: "pointer",
};

export const mainButton = {
  ...base,
  minHeight: 56,
  padding: "8px 28px",
  fontSize: "1.1875rem",
  background: tokens.color.ochre,
  color: tokens.color.ink,
  "&:hover": { filter: "brightness(1.08)" },
};

export const lineButton = {
  ...base,
  padding: "4px 18px",
  border: "1.5px solid currentColor",
  background: "transparent",
  color: tokens.color.white,
  "&:hover": { background: tokens.color.forest },
};
