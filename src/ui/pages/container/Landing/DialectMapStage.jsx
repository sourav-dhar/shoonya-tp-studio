import { forwardRef, useId } from "react";
import { Box } from "@mui/material";
import tokens from "../../../theme/tokens";
import { INDIA_PATH, TRIPURA_PATH } from "./mapPaths";
import {
  AREAS,
  INDIA_CAMERA,
  REGIONS,
  STAGE,
  TOWNS,
  TRIPURA_CAMERA,
  degrees,
  onStage,
  project,
  toStage,
} from "./mapView";

const { color } = tokens;

// Where the leader of a label starts, hidden under the label itself.
const LEADER_FROM = { left: 0.08 * STAGE.width, right: 0.92 * STAGE.width };

// Lines of longitude and latitude: every 10 degrees under India, every half degree under Tripura. True positions.
const graticule = (lons, lats) =>
  [
    ...lons.map((lon) => `M${project([lon, 0])[0]} ${project([0, 42])[1]}V${project([0, 0])[1]}`),
    ...lats.map((lat) => `M${project([55, 0])[0]} ${project([0, lat])[1]}H${project([105, 0])[0]}`),
  ].join("");
const WIDE_LINES = graticule([60, 70, 80, 90, 100], [0, 10, 20, 30, 40]);
const NEAR_LINES = graticule([90.5, 91, 91.5, 92, 92.5, 93], [22.5, 23, 23.5, 24, 24.5, 25]);

// Degree lettering along the edges, where the last view shows the lines.
const DEGREES = [
  ...[91.5, 92].map((lon) => ({ text: `${lon}°E`, at: { left: `${onStage([lon, 24]).left}%`, top: 6 } })),
  ...[23.5, 24].map((lat) => ({ text: `${lat}°N`, at: { top: `${onStage([91.5, lat]).top}%`, right: 6 } })),
];

const percent = ([x, y]) => ({ left: `${(x / STAGE.width) * 100}%`, top: `${(y / STAGE.height) * 100}%` });
// Tripura on the national map.
const MARK = toStage([0, 0], INDIA_CAMERA);
const INDIA_NAME = percent(toStage(project([78.8, 22.3]), INDIA_CAMERA));

const overlay = { position: "absolute", whiteSpace: "nowrap", lineHeight: 1.2 };
// Lettering on the map grows with the visitor's text size only as far as the map has room for it (cqw: hundredths of
// the map's width). The list beside the map says the same and grows without a limit.
const lettering = (size, room) => `min(${size}, ${room}cqw)`;

const chip = {
  ...overlay,
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
  transform: "translateY(-50%)",
  padding: "4px 8px",
  borderRadius: tokens.radius.sm,
  background: color.forestDeep,
  boxShadow: "0 4px 10px rgba(0, 0, 0, 0.35)",
  color: color.white,
  fontFamily: tokens.font.display,
  fontWeight: 700,
  fontSize: { xs: lettering("0.8125rem", 4.4), sm: lettering("1rem", 4.4) },
};

export const swatch = (tone, { influence, filled = true } = {}) => ({
  flexShrink: 0,
  width: 12,
  height: 12,
  boxSizing: "border-box",
  borderRadius: "50%",
  border: `2px ${influence ? "dashed" : "solid"} ${color[tone]}`,
  background: filled && !influence ? color[tone] : "transparent",
});

/**
 * The map itself. It is drawn once; useMapPlayer then moves the camera and fades the parts marked with data-layer and
 * data-region, without rendering again. The drawing is one image with a description; the lettering over it repeats the
 * list beside it, so it is hidden from assistive technology.
 */
const DialectMapStage = forwardRef(function DialectMapStage({ sx }, ref) {
  const id = useId().replace(/:/g, "");
  const tripura = `${id}-tripura`;

  return (
    <Box
      ref={ref}
      data-stage=""
      sx={{
        position: "relative",
        width: "100%",
        aspectRatio: `${STAGE.width} / ${STAGE.height}`,
        borderRadius: tokens.radius.sm,
        background: color.forestDeep,
        overflow: "hidden",
        containerType: "inline-size",
        contain: "layout paint",
        ...sx,
      }}
    >
      <Box
        component="svg"
        role="img"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-desc`}
        viewBox={`0 0 ${STAGE.width} ${STAGE.height}`}
        sx={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
      >
        <title id={`${id}-title`}>
          Map of India and Tripura: where Tripura&apos;s languages are mostly heard
        </title>
        <desc id={`${id}-desc`}>
          India, with Tripura marked in the north-east, then a closer map of Tripura. Sylheti is mostly heard in the
          north; Khas Bangla in the west, around Agartala; Noakhali in the south-west and south; Chittagonian is an
          influence in the far south. A second view places Kokborok across the state and names the other languages of
          Tripura by the areas where they are mostly heard. The places are approximate and are not borders.
        </desc>
        <defs>
          <clipPath id={tripura}>
            <path d={TRIPURA_PATH} />
          </clipPath>
          {REGIONS.map((region) => (
            <radialGradient key={region.code} id={`${id}-${region.code}`}>
              <stop offset="0%" stopColor={color[region.tone]} stopOpacity="0.85" />
              <stop offset="55%" stopColor={color[region.tone]} stopOpacity="0.45" />
              <stop offset="100%" stopColor={color[region.tone]} stopOpacity="0" />
            </radialGradient>
          ))}
        </defs>

        <g data-camera="" fill="none" strokeLinejoin="round">
          <g stroke={color.contour} strokeWidth="1" opacity="0.22">
            <path data-layer="wide" d={WIDE_LINES} vectorEffect="non-scaling-stroke" />
            <path data-layer="near" d={NEAR_LINES} vectorEffect="non-scaling-stroke" />
          </g>
          <path
            data-layer="country"
            d={INDIA_PATH}
            fill={color.forest}
            stroke={color.contour}
            strokeWidth="1.25"
            vectorEffect="non-scaling-stroke"
          />
          <path data-layer="state" d={TRIPURA_PATH} fill={color.forest} />
          <path data-layer="wash" d={TRIPURA_PATH} fill={color.ochre} fillOpacity="0.28" />
          <g clipPath={`url(#${tripura})`}>
            {REGIONS.flatMap((region) =>
              region.glows.map(({ at, r }) => {
                const [cx, cy] = project(at);
                return (
                  <circle
                    key={`${region.code} ${at}`}
                    data-region={region.code}
                    data-r={degrees(r)}
                    cx={cx}
                    cy={cy}
                    r={degrees(r)}
                    fill={`url(#${id}-${region.code})`}
                  />
                );
              })
            )}
          </g>
          {REGIONS.filter((region) => region.influence).flatMap((region) =>
            region.glows.map(({ at, r }) => {
              const [cx, cy] = project(at);
              return (
                <circle
                  key={`ring ${at}`}
                  data-region={region.code}
                  cx={cx}
                  cy={cy}
                  r={degrees(r * 0.8)}
                  stroke={color[region.tone]}
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                  vectorEffect="non-scaling-stroke"
                />
              );
            })
          )}
          <path
            data-layer="state"
            d={TRIPURA_PATH}
            stroke={color.paper}
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
          <path
            data-layer="mark"
            d={TRIPURA_PATH}
            fill={color.ochre}
            stroke={color.ochre}
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
        </g>

        <g data-layer="chrome" fill="none" stroke={color.ochre}>
          <circle cx={MARK[0]} cy={MARK[1]} r="24" strokeWidth="1.5" />
          <circle data-pulse="" cx={MARK[0]} cy={MARK[1]} r="24" strokeWidth="1.5" opacity="0" />
        </g>

        {REGIONS.map((region) => {
          const [x, y] = toStage(project(region.leader), TRIPURA_CAMERA);
          return (
            <g key={region.code} data-region={region.code}>
              <line
                x1={LEADER_FROM[region.chip.side]}
                y1={(region.chip.y / 100) * STAGE.height}
                x2={x}
                y2={y}
                stroke={color.paper}
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
              <circle cx={x} cy={y} r="3.5" fill={color.paper} />
            </g>
          );
        })}

        {AREAS.map((item) => {
          const [x, y] = toStage(project(item.at), TRIPURA_CAMERA);
          return (
            <g key={item.code} data-area={item.code}>
              <line
                x1={LEADER_FROM[item.chip.side]}
                y1={(item.chip.y / 100) * STAGE.height}
                x2={x}
                y2={y}
                stroke={color.paper}
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
              <circle cx={x} cy={y} r="3.5" fill={color.paper} />
            </g>
          );
        })}

        <g data-layer="towns">
          {TOWNS.map((town) => {
            const [cx, cy] = toStage(project(town.at), TRIPURA_CAMERA);
            return (
              <circle key={town.name} cx={cx} cy={cy} r="4.5" fill={color.ink} stroke={color.white} strokeWidth="2" />
            );
          })}
        </g>
      </Box>

      <Box aria-hidden="true" sx={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
        <Box
          component="span"
          data-layer="chrome"
          sx={{
            ...overlay,
            ...INDIA_NAME,
            transform: "translate(-50%, -50%)",
            color: color.paper,
            fontFamily: tokens.font.display,
            fontWeight: 800,
            fontSize: lettering("2.5rem", 9),
            letterSpacing: "0.12em",
          }}
        >
          India
        </Box>
        <Box data-layer="chrome" sx={{ position: "absolute", inset: 0 }}>
          <Box
            component="span"
            sx={{ ...chip, ...percent([MARK[0], MARK[1] - 48]), transform: "translate(-60%, -50%)" }}
          >
            Tripura
          </Box>
        </Box>
        <Box data-layer="towns" sx={{ position: "absolute", inset: 0 }}>
          {TOWNS.map((town) => {
            const { left, top } = onStage(town.at);
            return (
              <Box
                component="span"
                key={town.name}
                data-town=""
                sx={{
                  ...overlay,
                  left: town.end ? `calc(${left}% - 10px)` : `calc(${left}% + 10px)`,
                  top: `${top}%`,
                  transform: town.end ? "translate(-100%, -50%)" : "translateY(-50%)",
                  color: color.white,
                  fontSize: lettering("0.75rem", 3.4),
                  fontWeight: 500,
                  textShadow: `0 0 3px ${color.ink}, 0 0 6px ${color.ink}`,
                }}
              >
                {town.name}
              </Box>
            );
          })}
          {DEGREES.map((degree) => (
            <Box
              component="span"
              key={degree.text}
              className="tabular"
              sx={{ ...overlay, ...degree.at, color: color.ochre, fontSize: lettering("0.6875rem", 3.5) }}
            >
              {degree.text}
            </Box>
          ))}
        </Box>
        {REGIONS.map((region) => (
          <Box
            component="span"
            key={region.code}
            data-chip=""
            data-region={region.code}
            sx={{ ...chip, [region.chip.side]: "2%", top: `${region.chip.y}%` }}
          >
            <Box component="span" sx={swatch(region.tone, region)} />
            {region.name}
          </Box>
        ))}
        {AREAS.map((item) => (
          <Box
            component="span"
            key={item.code}
            data-area-chip=""
            data-area={item.code}
            sx={{
              ...chip,
              flexDirection: "column",
              alignItems: item.chip.side === "left" ? "flex-start" : "flex-end",
              gap: 0,
              [item.chip.side]: "2%",
              top: `${item.chip.y}%`,
              fontSize: { xs: lettering("0.75rem", 3.5), sm: lettering("0.9375rem", 3.5) },
            }}
          >
            {item.names.map((name) => (
              <span key={name}>{name}</span>
            ))}
          </Box>
        ))}
      </Box>
    </Box>
  );
});

export default DialectMapStage;

/** Paints one frame of mapView.frameAt onto the stage. */
export function drawFrame(stage, frame) {
  const { x, y, scale } = frame.camera;
  stage
    .querySelector("[data-camera]")
    .setAttribute(
      "transform",
      `translate(${STAGE.width / 2 - x * scale} ${STAGE.height / 2 - y * scale}) scale(${scale})`
    );
  stage.querySelectorAll("[data-layer]").forEach((part) => {
    part.style.opacity = String(frame.layers[part.dataset.layer]);
  });
  stage.querySelectorAll("[data-region]").forEach((part) => {
    const lit = frame.regions[part.dataset.region];
    part.style.opacity = String(lit);
    // A glow spreads as it comes up.
    if (part.dataset.r) part.setAttribute("r", String(Number(part.dataset.r) * (0.4 + 0.6 * lit)));
  });
  stage.querySelectorAll("[data-area]").forEach((part) => {
    part.style.opacity = String(frame.areas[part.dataset.area]);
  });
  const pulse = stage.querySelector("[data-pulse]");
  pulse.setAttribute("r", String(24 + 40 * frame.pulse));
  pulse.style.opacity = String(1 - frame.pulse);
}
