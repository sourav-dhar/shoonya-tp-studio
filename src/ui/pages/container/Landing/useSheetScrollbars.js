import { useEffect } from "react";

/**
 * While a page on the forest sheet is mounted, mark <html> so index.css themes
 * the page scrollbar from the palette. The not-yet-restyled app interior never
 * mounts these pages, so it keeps the browser's default scrollbar.
 */
export default function useSheetScrollbars() {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("atlas-sheet");
    return () => root.classList.remove("atlas-sheet");
  }, []);
}
