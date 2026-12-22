/** The pieces the builder's parts share: ids for focus, the row frame and the only client hint about length. */

export const ADD_FIELD = "schema-add-field";
export const inputId = (row) => `schema-${row.id}-main`;
export const upId = (row) => `schema-${row.id}-up`;
export const downId = (row) => `schema-${row.id}-down`;

/** Columns that collapse to one on a phone. `minmax(0, ...)` keeps long values from widening the page. */
export const grid = (sm, md = sm) => ({
  display: "grid",
  gap: 2,
  alignItems: "start",
  gridTemplateColumns: { xs: "minmax(0, 1fr)", sm, md },
});

export const rowFrame = { border: 1, borderColor: "divider", borderRadius: "4px", p: { xs: 1.5, sm: 2 } };

export const sectionTitle = { fontWeight: 700, mb: 1 };

/** Lengths are counted in characters (code points) as the server does, and nothing is cut off. */
export const tooLong = (value, max) => {
  const length = [...(value || "")].length;
  return length > max ? `Too long: ${length} of ${max} characters.` : "";
};

/** The theme shrinks checkbox and radio labels to 10px on a phone; these stay readable. */
export const readableLabel = { "& .MuiFormControlLabel-label": { fontSize: "0.875rem" } };
