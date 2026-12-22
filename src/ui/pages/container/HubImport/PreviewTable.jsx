import React, { useMemo, useState } from "react";
import PropTypes from "prop-types";
import {
  Box,
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";

/** A value is first shown up to here, and never beyond `LONGEST` (the server cuts there as well). */
const SHORT = 200;
const LONGEST = 1000;

const textStyle = { whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: "0.875rem", lineHeight: 1.5 };

const Missing = ({ children }) => (
  <Typography component="span" variant="body2" sx={{ fontStyle: "italic", color: "text.secondary" }}>
    {children}
  </Typography>
);

Missing.propTypes = { children: PropTypes.string.isRequired };

/** One value of a stranger's dataset: a text node, never markup and never a link. */
const Value = ({ value, where }) => {
  const [open, setOpen] = useState(false);
  if (value === null || value === undefined) return <Missing>no value</Missing>;
  if (value === "") return <Missing>empty text</Missing>;
  const characters = Array.from(String(value)); // whole characters, never half of a pair
  const long = characters.length > SHORT;
  const cut = characters.length >= LONGEST;
  const shown = characters.slice(0, long && !open ? SHORT : LONGEST).join("");
  return (
    <>
      <Box dir="auto" sx={textStyle}>
        {shown}
        {long && !open && <span aria-hidden="true">…</span>}
      </Box>
      {long && (
        <Button
          size="small"
          aria-expanded={open}
          aria-label={`${open ? "Show less" : "Show more"}: ${where}`}
          onClick={() => setOpen(!open)}
          sx={{ px: 0 }}
        >
          {open ? "Show less" : "Show more"}
        </Button>
      )}
      {cut && open && (
        <Typography variant="caption" component="p">
          Cut at 1,000 characters.
        </Typography>
      )}
    </>
  );
};

Value.propTypes = { value: PropTypes.oneOfType([PropTypes.string, PropTypes.number, PropTypes.bool]), where: PropTypes.string };

const ColumnName = ({ column }) => (
  <>
    <Box component="span" sx={{ display: "block", fontWeight: 700, overflowWrap: "anywhere" }}>
      <bdi>{column.name}</bdi>
    </Box>
    <Box component="span" sx={{ display: "block", fontWeight: 400, fontSize: "0.75rem", overflowWrap: "anywhere" }}>
      <bdi>{column.type}</bdi>
    </Box>
  </>
);

ColumnName.propTypes = { column: PropTypes.shape({ name: PropTypes.string, type: PropTypes.string }).isRequired };

/** On a phone a wide table shows one column at a time: each row is a list of its values instead. */
const RowList = ({ columns, rows, label }) => (
  <Box component="ol" aria-label={label} sx={{ listStyle: "none", p: 0, m: 0 }}>
    {rows.map((row, index) => (
      <Box component="li" key={index} sx={{ border: 1, borderColor: "divider", borderRadius: "4px", p: 1.5, mb: 2 }}>
        <Typography component="h3" variant="body2" sx={{ fontWeight: 700, mb: 1 }}>
          Row {index + 1}
        </Typography>
        <Box component="dl" sx={{ m: 0 }}>
          {columns.map((column, at) => (
            <Box key={at} sx={{ mb: 1.5 }}>
              <Typography component="dt" variant="body2">
                <ColumnName column={column} />
              </Typography>
              <Box component="dd" sx={{ m: 0 }}>
                <Value value={row.get(column.name)} where={`row ${index + 1}, ${column.name}`} />
              </Box>
            </Box>
          ))}
        </Box>
      </Box>
    ))}
  </Box>
);

const listProps = {
  columns: PropTypes.array.isRequired,
  rows: PropTypes.arrayOf(PropTypes.instanceOf(Map)).isRequired,
  label: PropTypes.string.isRequired,
};
RowList.propTypes = listProps;

const RowTable = ({ columns, rows, label }) => (
  // focusable, so that the keyboard can scroll it sideways
  <Box role="region" aria-label={label} tabIndex={0} sx={{ overflow: "auto", maxHeight: "70vh" }}>
    <Table size="small" aria-label={label}>
      <TableHead>
        <TableRow>
          <TableCell component="th" scope="col">
            Row
          </TableCell>
          {columns.map((column, at) => (
            <TableCell key={at} component="th" scope="col" sx={{ verticalAlign: "bottom" }}>
              {/* a width of its own: else an ordinary name breaks in the middle above a column of short values */}
              <Box sx={{ width: "max-content", maxWidth: "16rem" }}>
                <ColumnName column={column} />
              </Box>
            </TableCell>
          ))}
        </TableRow>
      </TableHead>
      <TableBody>
        {rows.map((row, index) => (
          <TableRow key={index}>
            <TableCell component="th" scope="row" sx={{ verticalAlign: "top" }}>
              {index + 1}
            </TableCell>
            {columns.map((column, at) => (
              <TableCell key={at} sx={{ verticalAlign: "top" }}>
                {/* long text gets room to be read; a short value takes little */}
                <Box sx={{ width: "max-content", minWidth: "6rem", maxWidth: "24rem" }}>
                  <Value value={row.get(column.name)} where={`row ${index + 1}, ${column.name}`} />
                </Box>
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </Box>
);

RowTable.propTypes = listProps;

/** The first rows of a subset. Column names come from the dataset, so rows are read as Maps, never as objects. */
const PreviewTable = ({ columns, rows, label }) => {
  const theme = useTheme();
  const narrow = useMediaQuery(theme.breakpoints.down("sm"));
  const maps = useMemo(() => rows.map((row) => new Map(Object.entries(row))), [rows]);
  if (!maps.length) return <Typography variant="body2">The viewer gave no rows for this subset.</Typography>;
  const Rows = narrow ? RowList : RowTable;
  return <Rows columns={columns} rows={maps} label={label} />;
};

PreviewTable.propTypes = {
  columns: PropTypes.arrayOf(PropTypes.shape({ name: PropTypes.string, type: PropTypes.string })).isRequired,
  rows: PropTypes.arrayOf(PropTypes.object).isRequired,
  label: PropTypes.string.isRequired,
};

export default PreviewTable;
