import React from "react";
import PropTypes from "prop-types";
import { Box, Typography } from "@mui/material";
import { licenceUnknown } from "./hubModel";

/** A list of names and values: two columns, one under the other on a phone. */
export const Facts = ({ children }) => (
  <Box
    component="dl"
    sx={{
      display: "grid",
      gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "14rem minmax(0, 1fr)" },
      columnGap: 2,
      rowGap: { xs: 0, sm: 1 },
      "& dd": { mb: { xs: 1, sm: 0 } },
    }}
  >
    {children}
  </Box>
);

Facts.propTypes = { children: PropTypes.node };

export const Fact = ({ name, children }) => (
  <>
    <Typography component="dt" variant="body2" sx={{ fontWeight: 700 }}>
      {name}
    </Typography>
    <Typography component="dd" variant="body2" sx={{ m: 0, minWidth: 0, overflowWrap: "anywhere" }}>
      {children}
    </Typography>
  </>
);

Fact.propTypes = { name: PropTypes.string.isRequired, children: PropTypes.node.isRequired };

/** The licence as the repository states it; one that says nothing is flagged in words as well as colour. */
export const Licence = ({ license }) => {
  if (!licenceUnknown(license)) return <bdi>{license}</bdi>;
  return (
    <Box component="span" sx={{ color: "error.main", fontWeight: 700 }}>
      {license ? (
        <>
          <bdi>{license}</bdi>: the licence is not known. Use the data only for private use.
        </>
      ) : (
        "No licence is stated. Use the data only for private use."
      )}
    </Box>
  );
};

Licence.propTypes = { license: PropTypes.string };
