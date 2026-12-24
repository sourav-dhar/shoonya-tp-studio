import { useCallback, useLayoutEffect, useRef } from "react";
import { Box } from "@mui/material";
import Pause from "@mui/icons-material/Pause";
import PlayArrow from "@mui/icons-material/PlayArrow";
import Replay from "@mui/icons-material/Replay";
import tokens from "../../../theme/tokens";
import LanguageCard from "./LanguageCard";
import LanguageMap from "./LanguageMap";
import { lineButton, mainButton } from "./buttons";
import { GROUPS } from "./mapView";
import useReducedMotion from "./useReducedMotion";
import useTour from "./useTour";

const { color } = tokens;
const PANEL = "languages-panel";
const tabId = (group) => `languages-tab-${group.id}`;

const CONTROLS = {
  playing: { label: "Pause", name: "Pause the tour", icon: Pause, press: "pause" },
  paused: { label: "Play", name: "Play the tour", icon: PlayArrow, press: "play" },
  done: { label: "Replay", name: "Replay the tour from India", icon: Replay, press: "replay" },
};

/** Pause, Play or Replay; not there when nothing moves by itself. */
function TourControl({ tour, sx }) {
  const control = CONTROLS[tour.status];
  if (!control) return null;
  const Icon = control.icon;
  return (
    <Box
      component="button"
      type="button"
      aria-label={control.name}
      onClick={tour[control.press]}
      sx={{ ...lineButton, pointerEvents: "auto", background: color.forestDeep, ...sx }}
    >
      <Icon aria-hidden="true" fontSize="small" />
      {control.label}
    </Box>
  );
}

/**
 * The first screen: what this is on the left, the map behind, and on the right three tabs with one card for the
 * language the map is showing. On a narrow screen the same parts stack, with the map between the tabs and the card.
 */
export default function Atlas({ onJoin, size }) {
  const wrapRef = useRef(null);
  const introRef = useRef(null);
  const tabsRef = useRef(null);
  const stageRef = useRef(null);
  const cardRef = useRef(null);
  const mapRef = useRef(null);
  const narrow = size === "narrow";
  const compact = size === "compact";
  const reduced = useReducedMotion();
  const tour = useTour({ groups: GROUPS, stageRef, mapRef, reduced });

  const group = GROUPS[tour.g];
  // Until the zoom arrives the card waits on the first language and nothing is lit.
  const stop = group.stops[tour.s];
  const onMap = tour.arrived ? stop : null;

  const measure = useCallback(
    (w, h) => {
      if (narrow)
        return {
          india: { x: 16, y: 28, w: w - 32, h: h - 48 },
          tripura: { x: 40, y: 20, w: w - 80, h: h - 52 },
        };
      const wrap = wrapRef.current;
      const pad = parseFloat(window.getComputedStyle(wrap).paddingLeft) || 0;
      const left = wrap.getBoundingClientRect().left - stageRef.current.getBoundingClientRect().left;
      const from = left + pad + introRef.current.offsetWidth;
      const to = left + wrap.offsetWidth - pad - tabsRef.current.offsetWidth;
      return {
        india: { x: from - 20, y: h * 0.12, w: to - from + 10, h: h * 0.76 },
        tripura: { x: from - 8, y: Math.max(92, h * 0.12), w: to - from - 34, h: h * 0.74 },
      };
    },
    [narrow]
  );

  // Where the line from the map ends: the left edge of the card, or its top when the card is under the map.
  const leader = useCallback(() => {
    const stage = stageRef.current.getBoundingClientRect();
    const card = cardRef.current.getBoundingClientRect();
    if (narrow) return [40, card.top - stage.top, false];
    return [card.left - stage.left, card.top - stage.top + 44, true];
  }, [narrow]);

  // Declared after the callbacks it uses, and run once every ref below is in place.
  useLayoutEffect(() => {
    mapRef.current.layout();
  }, [size]);

  // A press of a mouse or a finger on the panel also gives it focus; only the keyboard's holds the tour.
  const pressing = useRef(false);
  const onPanelFocus = (event) => {
    if (event.target !== event.currentTarget || !pressing.current) tour.hold();
  };

  const onTabKey = (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    const count = GROUPS.length;
    const list = [...tabsRef.current.querySelectorAll('[role="tab"]')];
    let to = null;
    // From the tab with focus: the tour may have moved the selection on since it was focused.
    if (step) to = (list.indexOf(event.target) + step + count) % count;
    else if (event.key === "Home") to = 0;
    else if (event.key === "End") to = count - 1;
    if (to === null) return;
    event.preventDefault();
    tour.chooseGroup(to);
    list[to].focus();
  };

  const above = { position: "relative", zIndex: 1 };

  return (
    <Box
      component="section"
      aria-label="The languages of Tripura"
      data-hero=""
      data-layout={size}
      sx={{ position: "relative", background: color.forestDeep, overflow: "hidden", color: color.paper }}
    >
      <Box
        ref={wrapRef}
        sx={
          narrow
            ? { boxSizing: "border-box", maxWidth: 640, marginX: "auto", padding: `96px ${tokens.space(2)} 0` }
            : {
                boxSizing: "border-box",
                maxWidth: 1360,
                minHeight: "max(100vh, 720px)",
                marginX: "auto",
                padding: `max(112px, 14vh) ${tokens.space(compact ? 4 : 6)} 96px`,
                display: "grid",
                gridTemplateColumns: compact
                  ? "minmax(0, 19rem) minmax(0, 1fr) minmax(0, 21rem)"
                  : "minmax(0, 25rem) minmax(0, 1fr) minmax(0, 24rem)",
                gridTemplateRows: "auto 1fr",
              }
        }
      >
        <Box ref={introRef} sx={{ ...above, ...(!narrow && { gridColumn: 1, gridRow: "1 / 3" }) }}>
          <Box
            component="h1"
            sx={{
              margin: 0,
              fontFamily: tokens.font.display,
              fontWeight: 800,
              fontSize: narrow
                ? "min(clamp(2.5rem, 11.5vw, 4rem), 14vw)"
                : compact
                ? "2.75rem"
                : "clamp(2.75rem, 4.3vw, 4.25rem)",
              lineHeight: 0.98,
              letterSpacing: "-0.035em",
              color: color.white,
              textWrap: "balance",
            }}
          >
            Every language of Tripura, on one map.
          </Box>
          <Box
            component="p"
            sx={{
              margin: 0,
              marginTop: tokens.space(narrow ? 2 : 3),
              maxWidth: narrow ? "36ch" : "30ch",
              fontSize: narrow || compact ? "1.0625rem" : "1.1875rem",
              lineHeight: 1.45,
            }}
          >
            We are building verified datasets for Kokborok, for Bengali as Tripura speaks it, and for the other languages
            of Tripura.
          </Box>
          <Box
            component="button"
            type="button"
            onClick={onJoin}
            sx={{ ...mainButton, marginTop: tokens.space(narrow ? 3 : 4) }}
          >
            Join a language
          </Box>
          <Box component="small" sx={{ display: "block", marginTop: tokens.space(1), fontSize: "0.9375rem" }}>
            Sign-up is by invitation.
          </Box>
        </Box>

        <Box
          ref={tabsRef}
          role="tablist"
          aria-label="Languages"
          onKeyDown={onTabKey}
          sx={{
            ...above,
            display: "flex",
            flexWrap: "wrap",
            alignSelf: "start",
            justifyContent: narrow ? "space-between" : "flex-start",
            columnGap: tokens.space(narrow ? 1 : compact ? 2 : 3),
            borderBottom: `1px solid ${color.paper}4D`,
            ...(narrow ? { marginTop: "44px" } : { gridColumn: 3, gridRow: 1 }),
          }}
        >
          {GROUPS.map((each, g) => (
            <Box
              component="button"
              type="button"
              role="tab"
              key={each.id}
              id={tabId(each)}
              aria-controls={PANEL}
              aria-selected={g === tour.g}
              tabIndex={g === tour.g ? 0 : -1}
              onClick={() => tour.chooseGroup(g)}
              sx={{
                position: "relative",
                minHeight: narrow ? 52 : 44,
                margin: 0,
                padding: "0 0 12px",
                border: 0,
                background: "none",
                textAlign: "left",
                whiteSpace: "nowrap",
                cursor: "pointer",
                fontFamily: tokens.font.display,
                fontWeight: 700,
                fontSize: narrow ? "clamp(1rem, 4.4vw, 1.125rem)" : compact ? "1rem" : "1.125rem",
                lineHeight: 1.2,
                color: g === tour.g ? color.white : color.paper,
                "&:hover": { color: color.white },
                "&::after": {
                  content: '""',
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: "-2px",
                  height: "4px",
                  background: color.ochre,
                  transform: g === tour.g ? "none" : "scaleX(0)",
                  transformOrigin: "left",
                  transition: "transform 0.4s cubic-bezier(0.16, 1, 0.3, 1)",
                },
                "@media (prefers-reduced-motion: reduce)": { "&::after": { transition: "none" } },
              }}
            >
              {each.name}{" "}
              <Box
                component="span"
                className="tabular"
                sx={{ display: "block", marginTop: "2px", fontFamily: tokens.font.body, fontWeight: 400, fontSize: "0.9375rem" }}
              >
                {each.figure}
              </Box>
            </Box>
          ))}
        </Box>

        <LanguageMap
          ref={mapRef}
          stageRef={stageRef}
          data-state={tour.status}
          groups={GROUPS}
          group={group}
          stop={onMap}
          measure={measure}
          leader={leader}
          watch={[introRef, tabsRef]}
          reduced={reduced}
          sx={
            narrow
              ? { position: "relative", height: "min(92vw, 28rem)", marginX: -2 }
              : { position: "absolute", inset: 0 }
          }
        >
          {narrow && <TourControl tour={tour} sx={{ position: "absolute", right: 16, bottom: 12 }} />}
        </LanguageMap>

        <Box
          role="tabpanel"
          id={PANEL}
          aria-labelledby={tabId(group)}
          tabIndex={0}
          onFocus={onPanelFocus}
          onMouseDown={() => (pressing.current = true)}
          onMouseUp={() => (pressing.current = false)}
          onBlur={() => (pressing.current = false)}
          sx={{
            ...above,
            minWidth: 0,
            outlineOffset: "6px",
            ...(!narrow && { gridColumn: 3, gridRow: 2, marginTop: "20px", minHeight: 452 }),
          }}
        >
          <LanguageCard
            ref={cardRef}
            stops={group.stops}
            stop={stop}
            announce={tour.status !== "playing"}
            wiped={tour.arrived}
            compact={compact}
            narrow={narrow}
          />
          {group.stops.length > 1 && (
            <Box
              component="ul"
              // Given its role: some browsers drop the role of a list without markers.
              role="list"
              aria-label={group.listName}
              sx={{ listStyle: "none", margin: 0, marginTop: tokens.space(2), padding: 0, columns: "8.5rem 2", columnGap: tokens.space(1) }}
            >
              {group.stops.map((each, s) => {
                const current = tour.arrived && s === tour.s;
                return (
                  <Box component="li" key={each.code} sx={{ breakInside: "avoid", paddingBottom: "2px" }}>
                    <Box
                      component="button"
                      type="button"
                      aria-current={current || undefined}
                      onClick={() => tour.choose(tour.g, s)}
                      sx={{
                        display: "block",
                        width: "100%",
                        minHeight: narrow ? 44 : 34,
                        margin: 0,
                        padding: "0 10px",
                        border: 0,
                        borderRadius: tokens.radius.sm,
                        background: current ? color.ochre : "transparent",
                        color: current ? color.ink : color.paper,
                        textAlign: "left",
                        cursor: "pointer",
                        overflowWrap: "anywhere",
                        fontFamily: tokens.font.display,
                        fontWeight: 600,
                        fontSize: compact ? "1rem" : "1.0625rem",
                        lineHeight: 1.2,
                        transition: "background-color 0.3s, color 0.3s",
                        "&:hover": current ? undefined : { background: color.forest, color: color.white },
                        "@media (prefers-reduced-motion: reduce)": { transition: "none" },
                      }}
                    >
                      {each.name}
                    </Box>
                  </Box>
                );
              })}
            </Box>
          )}
          <Box component="p" sx={{ margin: 0, marginTop: "14px", fontSize: "0.9375rem" }}>
            {group.status}
          </Box>
        </Box>
      </Box>

      <Box
        sx={
          narrow
            ? { marginTop: "20px" }
            : { position: "absolute", left: 0, right: 0, bottom: 24, zIndex: 2, pointerEvents: "none" }
        }
      >
        <Box
          sx={{
            boxSizing: "border-box",
            maxWidth: narrow ? 640 : 1360,
            marginX: "auto",
            paddingX: tokens.space(narrow ? 2 : compact ? 4 : 6),
            paddingBottom: narrow ? "28px" : 0,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "20px",
            fontSize: "0.875rem",
          }}
        >
          {!narrow && <TourControl tour={tour} />}
          <Box component="p" sx={{ margin: 0 }}>
            Places are approximate, and they are not borders.
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
