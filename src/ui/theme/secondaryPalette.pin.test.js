// The card's "secondary buttons are readable" fix is dropped (P-152): there is nothing to fix. The secondary palette is
// white with black text (21:1), nothing draws a Button with color="secondary", and the only users are a spinner on the
// primary fill (CircularProgress color="secondary" inside AddUsersDialog, InviteUsersDialog, UpdateEmailDialog,
// AddWorkspaceDialog, ConfirmDialog: white on forest) and secondary.contrastText text on a white box (ProjectCard,
// DatasetCard). This pins both readings so a later palette edit cannot make either unreadable.
import theme from "./theme";
import { contrastRatio } from "./contrast";

describe("the secondary palette stays readable", () => {
  const { primary, secondary } = theme.palette;

  test("secondary reads on the primary fill (a white spinner on a contained primary button)", () => {
    expect(contrastRatio(secondary.main, primary.main)).toBeGreaterThanOrEqual(4.5);
  });

  test("secondary.contrastText reads on secondary.main (text in the secondary colour pair)", () => {
    expect(contrastRatio(secondary.contrastText, secondary.main)).toBeGreaterThanOrEqual(4.5);
  });
});
