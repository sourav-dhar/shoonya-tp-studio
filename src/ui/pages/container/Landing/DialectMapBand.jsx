import { useCallback, useRef, useState } from "react";
import { Box, Typography } from "@mui/material";
import Pause from "@mui/icons-material/Pause";
import PlayArrow from "@mui/icons-material/PlayArrow";
import Replay from "@mui/icons-material/Replay";
import tokens from "../../../theme/tokens";
import DialectMapStage, { drawFrame, swatch } from "./DialectMapStage";
import { BENGALI_END, DURATION, OTHERS, REGIONS, STAGE, UNPLACED, frameAt } from "./mapView";
import useMapPlayer from "./useMapPlayer";
import useReducedMotion from "./useReducedMotion";

const { color } = tokens;
const SIDE_BY_SIDE = "@media (min-width: 900px)";
// As wide as its column, but no taller than the screen it plays on.
const MAP_WIDTH = `min(35rem, max(19rem, calc(82vh * ${STAGE.width} / ${STAGE.height})))`;

const control = {
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
  minHeight: 44,
  padding: "0 16px",
  border: `1.5px solid ${color.paper}`,
  borderRadius: tokens.radius.sm,
  background: color.forestDeep,
  color: color.white,
  fontFamily: tokens.font.label,
  fontWeight: 700,
  fontSize: "1rem",
  cursor: "pointer",
  "&:hover": { background: color.forest },
  '&[aria-disabled="true"]': { opacity: 0.45, cursor: "default", background: color.forestDeep },
};

const heading3 = {
  paddingX: tokens.space(1.5),
  fontFamily: tokens.font.display,
  fontWeight: 700,
  fontSize: "1.375rem",
  color: color.ochre,
};

function Control({ name, icon: Icon, children, ...props }) {
  return (
    <Box component="button" type="button" aria-label={name} sx={control} {...props}>
      <Icon aria-hidden="true" fontSize="small" />
      {children}
    </Box>
  );
}

/**
 * The band under the first screen: India, then Tripura up close, then where each Bengali dialect is mostly heard. The
 * list says in words what the map shows, and follows it.
 */
export default function DialectMapBand() {
  const stageRef = useRef(null);
  const [lit, setLit] = useState(0);
  const [chapter, setChapter] = useState("bengali");
  const reduced = useReducedMotion();
  const draw = useCallback((t) => {
    const frame = frameAt(t);
    drawFrame(stageRef.current, frame);
    setLit(frame.lit);
    setChapter(frame.chapter);
  }, []);
  const { status, play, pause, replay, show, moving } = useMapPlayer(stageRef, draw, reduced);
  const playing = status === "playing";
  const done = status === "done";

  return (
    <Box
      component="section"
      aria-labelledby="dialect-map-heading"
      data-state={status}
      sx={{ position: "relative", zIndex: 1, paddingTop: { xs: tokens.space(6), md: tokens.space(10) } }}
    >
      <Box
        sx={{
          boxSizing: "border-box",
          maxWidth: 1360,
          marginX: "auto",
          paddingX: { xs: 2, md: 6 },
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr)",
          gridTemplateAreas: '"head" "map" "list"',
          columnGap: tokens.space(6),
          rowGap: tokens.space(3),
          alignItems: "start",
          [SIDE_BY_SIDE]: {
            gridTemplateColumns: "minmax(0, 7fr) minmax(0, 5fr)",
            gridTemplateAreas: '"map head" "map list"',
            gridTemplateRows: "auto 1fr",
          },
        }}
      >
        <Box sx={{ gridArea: "head", borderTop: `2px solid ${color.ochre}`, paddingTop: tokens.space(2) }}>
          <Typography
            id="dialect-map-heading"
            component="h2"
            sx={{
              fontFamily: tokens.font.display,
              fontWeight: 700,
              fontSize: { xs: "1.75rem", md: "2.25rem" },
              lineHeight: 1.1,
              letterSpacing: "-0.01em",
              color: color.white,
              textWrap: "balance",
            }}
          >
            Tripura&apos;s languages, place by place
          </Typography>
          <Typography
            sx={{ marginTop: tokens.space(1.5), maxWidth: "46ch", lineHeight: 1.5, color: color.paper }}
          >
            Roughly where each is mostly heard, first Bengali and its dialects, then the other languages. The places are
            approximate, and they are not borders.
          </Typography>
        </Box>

        <Box sx={{ gridArea: "map", width: "100%", maxWidth: MAP_WIDTH, justifySelf: "center" }}>
          <Box role="group" aria-label="What the map shows" sx={{ display: "flex", flexWrap: "wrap", gap: tokens.space(1), mb: 1.5 }}>
            {[
              ["bengali", "Bengali dialects", BENGALI_END],
              ["others", "Other languages", DURATION],
            ].map(([key, label, at]) => (
              <Box
                component="button"
                type="button"
                key={key}
                aria-pressed={chapter === key}
                onClick={() => show(at)}
                sx={{
                  ...control,
                  '&[aria-pressed="true"]': { background: color.paper, color: color.ink },
                }}
              >
                {label}
              </Box>
            ))}
          </Box>
          <DialectMapStage ref={stageRef} />
          <Box
            sx={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: tokens.space(1),
              marginTop: tokens.space(1.5),
            }}
          >
            {moving && (
              <Box sx={{ display: "flex", gap: tokens.space(1) }}>
                <Control
                  name={playing || done ? "Pause the map" : "Play the map"}
                  icon={playing || done ? Pause : PlayArrow}
                  // Kept in place when the sequence has ended, so that focus is not lost from under a keyboard user.
                  aria-disabled={done || undefined}
                  onClick={done ? undefined : playing ? pause : play}
                >
                  {playing || done ? "Pause" : "Play"}
                </Control>
                <Control name="Replay the map" icon={Replay} onClick={replay}>
                  Replay
                </Control>
              </Box>
            )}
            <Typography sx={{ marginLeft: "auto", fontSize: "0.8125rem", color: color.paper }}>
              Made with Natural Earth.
            </Typography>
          </Box>
        </Box>

        <Box sx={{ gridArea: "list" }}>
          <Typography component="h3" sx={heading3}>
            Bengali, 63.4%
          </Typography>
          <Box component="ul" sx={{ listStyle: "none", margin: 0, padding: 0 }}>
            {[...REGIONS, ...UNPLACED].map((region, i) => {
              const on = i < lit && i < REGIONS.length;
              return (
                <Box
                  component="li"
                  key={region.code}
                  data-dialect={region.code}
                  data-lit={on}
                  sx={{
                    display: "flex",
                    alignItems: "baseline",
                    gap: tokens.space(1.5),
                    padding: tokens.space(1.5),
                    marginTop: tokens.space(0.5),
                    borderRadius: tokens.radius.sm,
                    background: on ? color.forestDeep : "transparent",
                    transition: `background-color ${tokens.motion.base} ease-out`,
                    "@media (prefers-reduced-motion: reduce)": { transition: "none" },
                  }}
                >
                  {/* A key to the map; a dialect that is not on it has none, only the room for one. */}
                  <Box
                    component="span"
                    aria-hidden="true"
                    sx={region.tone ? swatch(region.tone, { ...region, filled: on }) : { flexShrink: 0, width: 12 }}
                  />
                  <Box>
                    <Typography
                      component="span"
                      sx={{
                        display: "block",
                        fontFamily: tokens.font.display,
                        fontWeight: 700,
                        fontSize: "1.25rem",
                        lineHeight: 1.2,
                        color: color.white,
                      }}
                    >
                      {region.name}
                    </Typography>
                    <Typography
                      component="span"
                      sx={{ display: "block", fontSize: "0.9375rem", lineHeight: 1.5, color: color.paper }}
                    >
                      {region.area}
                    </Typography>
                  </Box>
                </Box>
              );
            })}
          </Box>
          <Typography component="h3" sx={{ ...heading3, marginTop: tokens.space(3) }}>
            Other languages
          </Typography>
          <Box component="ul" aria-label="Other languages" sx={{ listStyle: "none", margin: 0, padding: 0 }}>
            {OTHERS.map((item) => (
              <Box component="li" key={item.code} sx={{ padding: `4px ${tokens.space(1.5)}` }}>
                <Typography
                  component="span"
                  sx={{ fontFamily: tokens.font.display, fontWeight: 700, color: color.white }}
                >
                  {item.name}
                  {item.share && `, ${item.share}`}
                </Typography>
                <Typography
                  component="span"
                  sx={{ display: "block", fontSize: "0.875rem", lineHeight: 1.45, color: color.paper }}
                >
                  {item.area}
                </Typography>
              </Box>
            ))}
          </Box>
          <Typography
            sx={{
              marginTop: tokens.space(2),
              paddingX: tokens.space(1.5),
              maxWidth: "46ch",
              fontSize: "0.8125rem",
              lineHeight: 1.5,
              color: color.paper,
            }}
          >
            Percentages are each mother tongue&apos;s share of the state&apos;s people in the 2011 Census, which does not
            count the Bengali dialects separately. No separate figure is shown for the other languages.
          </Typography>
        </Box>
      </Box>
    </Box>
  );
}
