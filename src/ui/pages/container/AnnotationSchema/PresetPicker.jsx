import React, { useState } from "react";
import PropTypes from "prop-types";
import { Box, Button, MenuItem, TextField, Typography } from "@mui/material";

/** Choose a ready-made form. The builder asks before it replaces something the owner changed. */
const PresetPicker = ({ presets, onUse }) => {
  const [id, setId] = useState("");
  const preset = presets.find((p) => p.id === id);
  return (
    <Box>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "center" }}>
        <TextField
          id="schema-preset"
          select
          label="Ready-made form"
          size="small"
          value={id}
          sx={{ width: { xs: "100%", sm: 360 } }}
          onChange={(e) => setId(e.target.value)}
        >
          {presets.map((p) => (
            <MenuItem key={p.id} value={p.id} sx={{ whiteSpace: "normal" }}>
              {p.title}
            </MenuItem>
          ))}
        </TextField>
        <Button variant="outlined" disabled={!preset} onClick={() => onUse(preset)}>
          Use this form
        </Button>
      </Box>
      {preset?.description && (
        <Typography variant="body2" sx={{ mt: 1, maxWidth: "75ch" }}>
          {preset.description}
        </Typography>
      )}
    </Box>
  );
};

PresetPicker.propTypes = {
  presets: PropTypes.arrayOf(
    PropTypes.shape({ id: PropTypes.string, title: PropTypes.string, description: PropTypes.string })
  ).isRequired,
  onUse: PropTypes.func.isRequired,
};

export default PresetPicker;
