/** The pieces the export screens share. */
import React, { useId } from "react";
import PropTypes from "prop-types";
import { Box, Checkbox, FormControlLabel, Typography } from "@mui/material";
import { tokens } from "../../../theme/tokens";

export const headingStyle = { fontFamily: tokens.font.display, fontWeight: 700, lineHeight: 1.2, color: tokens.color.ink };

export const textStyle = { overflowWrap: "anywhere", maxWidth: "70ch" };

/** A part under its own heading, ruled off from the one above. It is a region named by the heading. */
export const Part = ({ title, level = "h4", children }) => {
  const id = useId();
  return (
    <Box component="section" aria-labelledby={id} sx={{ borderTop: `1px solid ${tokens.color.water}`, pt: 2, mt: 3 }}>
      <Typography id={id} component={level} sx={{ ...headingStyle, fontSize: "1.125rem", mb: 1 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
};

Part.propTypes = { title: PropTypes.string.isRequired, level: PropTypes.string, children: PropTypes.node };

/** A tick box whose words may take several lines (the app's theme holds a label to one). */
export const Check = ({ label, hint, ...rest }) => {
  const id = useId();
  return (
    <Box>
      <FormControlLabel
        sx={{ alignItems: "flex-start", height: "auto", mr: 0, "& .MuiCheckbox-root": { mt: -1 } }}
        control={<Checkbox {...rest} inputProps={hint ? { "aria-describedby": id } : undefined} />}
        label={
          <Typography variant="body2" component="span" sx={{ ...textStyle, display: "block" }}>
            {label}
          </Typography>
        }
      />
      {hint && (
        <Typography id={id} variant="caption" component="p" sx={{ ...textStyle, pl: 4, m: 0 }}>
          {hint}
        </Typography>
      )}
    </Box>
  );
};

Check.propTypes = { label: PropTypes.node.isRequired, hint: PropTypes.node };

/** How each tone of a standing looks: the legend's swatch. Vermilion is "there is data", water is "still open". */
const SWATCH = {
  default: { bgcolor: tokens.color.water, borderColor: tokens.color.contour },
  success: { bgcolor: tokens.color.vermilion, borderColor: tokens.color.forest },
  error: { bgcolor: tokens.field.error, borderColor: tokens.field.error },
  warning: { bgcolor: tokens.color.paper, borderColor: tokens.field.border, borderStyle: "dashed" },
};

/** Where an export stands: always in words, with a swatch that only repeats them. */
export const Standing = ({ standing }) => (
  <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 1, fontWeight: 700 }}>
    <Box
      component="span"
      aria-hidden="true"
      sx={{ width: 12, height: 12, borderRadius: "3px", border: "1.5px solid", flex: "none", ...SWATCH[standing.tone] }}
    />
    {standing.word}
  </Box>
);

Standing.propTypes = { standing: PropTypes.shape({ word: PropTypes.string, tone: PropTypes.string }).isRequired };

/** Lines of text as a list, with the name of the heading above it. */
export const Lines = ({ lines, labelledBy }) => (
  <Box component="ul" aria-labelledby={labelledBy} sx={{ m: 0, pl: 2.5 }}>
    {lines.map((line) => (
      <Typography key={line} component="li" variant="body2" sx={textStyle}>
        <bdi>{line}</bdi>
      </Typography>
    ))}
  </Box>
);

Lines.propTypes = { lines: PropTypes.arrayOf(PropTypes.string).isRequired, labelledBy: PropTypes.string };
