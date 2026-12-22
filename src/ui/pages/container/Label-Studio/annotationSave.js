// Which annotation row a Label Studio task screen may write.

// The server row behind the annotation in Label Studio. Label Studio keeps the row's id as `pk`. The ids inside the
// result cannot identify a row: they change when an answer is removed or ticked again, and a reviewer's copy of a row
// carries the same ones.
export const rowOf = (rows, selected) =>
  selected && selected.type !== "prediction"
    ? rows.find((row) => String(row.id) === String(selected.pk))
    : undefined;

// The same, but only the row remembered as this user's to write (null on a read-only screen).
export const editableRow = (rows, rowId, selected) => {
  const row = rowOf(rows, selected);
  return row && row.id === rowId ? row : undefined;
};
