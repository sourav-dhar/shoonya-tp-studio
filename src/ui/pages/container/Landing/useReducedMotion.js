import { useMediaQuery } from "@mui/material";

/** True when the visitor asks the OS or browser to reduce motion. Known from the first render: this app is never
    rendered on a server, and a first pass that says "no" would start motion nobody asked for. */
export default function useReducedMotion() {
  return useMediaQuery("(prefers-reduced-motion: reduce)", { noSsr: true });
}
