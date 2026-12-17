import { useMediaQuery } from "@mui/material";

/** True when the visitor asks the OS or browser to reduce motion. */
export default function useReducedMotion() {
  return useMediaQuery("(prefers-reduced-motion: reduce)");
}
