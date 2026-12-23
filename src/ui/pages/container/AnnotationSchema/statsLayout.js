/**
 * The tables of the "Answers" page. Plain HTML tables: the theme's MUI table rows are striped in two colours, which
 * would compete with the bars.
 */
export const dataTable = {
  width: "100%",
  borderCollapse: "collapse",
  typography: "body2",
  "& caption": { textAlign: "left", fontWeight: 700, pb: 0.5 },
  "& th, & td": {
    textAlign: "left",
    verticalAlign: "top",
    py: 1,
    px: 0.5,
    borderBottom: 1,
    borderColor: "divider",
    overflowWrap: "break-word",
  },
  "& tbody th": { fontWeight: 400 },
};

export const numberCell = {
  "&&": { textAlign: "right", whiteSpace: "nowrap", overflowWrap: "normal" },
  width: "1%",
  fontVariantNumeric: "tabular-nums",
};
