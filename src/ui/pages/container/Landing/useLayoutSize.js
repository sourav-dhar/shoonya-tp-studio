import { useLayoutEffect, useState } from "react";

// The three columns need this much room in rem, so that large browser text stacks them too.
const COLUMNS_FROM_REM = 62.5;
// Below this the columns, the headline and the tabs are a size smaller.
const ROOMY_FROM_REM = 75;

const read = () => {
  const page = document.documentElement;
  const width = page.clientWidth || window.innerWidth;
  const rem = parseFloat(window.getComputedStyle(page).fontSize) || 16;
  if (width / rem < COLUMNS_FROM_REM) return "narrow";
  return width / rem < ROOMY_FROM_REM ? "compact" : "wide";
};

/**
 * "wide" or "compact" (map behind, text on the left, tabs and card on the right) or "narrow" (everything stacked, the
 * map between the tabs and the card). Read in script, in rem, so that large browser text stacks the page as a narrow
 * screen does. `probe` is a 1rem box: it changes size when the visitor's text size does.
 */
export default function useLayoutSize(probe) {
  const [size, setSize] = useState(read);
  useLayoutEffect(() => {
    const update = () => setSize(read());
    update();
    window.addEventListener("resize", update);
    const observer = typeof window.ResizeObserver === "undefined" ? null : new window.ResizeObserver(update);
    observer?.observe(probe.current);
    observer?.observe(document.documentElement);
    return () => {
      window.removeEventListener("resize", update);
      observer?.disconnect();
    };
  }, [probe]);
  return size;
}
