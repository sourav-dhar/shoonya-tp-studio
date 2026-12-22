import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ThemeProvider } from "@mui/material";
import Guidelines from "./Guidelines";
import theme from "../../../theme/theme";
import axiosInstance from "../../../../utils/API_Instance/API_Instance";
import { setViewportWidth, resetViewport } from "../../../../test-utils/viewport";

jest.mock("../../../../utils/API_Instance/API_Instance", () => ({ get: jest.fn() }));

const HTML = '<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>';

const SCHEMA = {
  format: 1,
  instructions: `Write the dialect as it is spoken.\n${HTML}`,
  questions: [
    {
      name: "verdict",
      title: "Is it right?",
      type: "single_choice",
      options: [{ code: "yes", label: "Yes", description: "<b>bold</b> yes", hotkey: "y" }],
    },
  ],
};

const answers = (status, data) => axiosInstance.get.mockResolvedValue({ status, data });
const ok = () => answers(200, { active: { version: 1, schema: SCHEMA } });

const view = (props = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <Guidelines guidedProject={1} projectId="1" screen="annotate" {...props} />
    </ThemeProvider>
  );

const toggle = () => screen.getByRole("button", { name: "Guidelines and shortcuts" });
const open = () => fireEvent.click(toggle());

beforeEach(() => {
  localStorage.clear();
  axiosInstance.get.mockReset();
  setViewportWidth(1280);
});
afterEach(resetViewport);

describe("where it is absent", () => {
  it.each([
    ["no custom project is on screen", { guidedProject: null }],
    ["the custom project is the one of the screen before", { guidedProject: 2 }],
  ])("draws nothing and asks for nothing when %s", (_, props) => {
    const { container } = view(props);
    expect(container).toBeEmptyDOMElement();
    expect(axiosInstance.get).not.toHaveBeenCalled();
  });

  it("goes away when the project has no questions (404)", async () => {
    answers(404, { message: "This project has no custom questions." });
    const { container } = view();
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});

describe("content", () => {
  it("reads the schema of the project once", async () => {
    ok();
    view();
    open();
    await screen.findByText(/Write the dialect as it is spoken/);
    expect(axiosInstance.get.mock.calls).toEqual([["/projects/1/schema/"]]);
  });

  it("shows HTML as text", async () => {
    ok();
    view();
    open();
    const panel = await screen.findByRole("complementary", { name: "Guidelines and shortcuts" });
    expect(await within(panel).findByText(/onerror/)).toHaveTextContent("<script>window.__pwned=1</script>");
    expect(within(panel).getByText("<b>bold</b> yes")).toBeInTheDocument();
    expect(within(panel).queryByRole("img")).toBeNull();
    expect(window.__pwned).toBeUndefined();
  });

  it("lists the form's keys, and Ctrl+Enter only on the annotator screen", async () => {
    ok();
    view();
    open();
    const panel = await screen.findByRole("complementary");
    expect(await within(panel).findByText("y", { selector: "kbd" })).toBeInTheDocument();
    expect(within(panel).getByText("Ctrl+Enter", { selector: "kbd" })).toBeInTheDocument();
  });

  it("has no submit key on a review screen", async () => {
    ok();
    view({ screen: "review" });
    open();
    const panel = await screen.findByRole("complementary");
    await within(panel).findByText("y", { selector: "kbd" });
    expect(within(panel).queryByText("Ctrl+Enter")).toBeNull();
  });

  it("says so when the schema cannot be read, and tries again", async () => {
    answers(500, {});
    view();
    open();
    expect(await screen.findByText("The guidelines could not be loaded.")).toBeInTheDocument();
    ok();
    const again = screen.getByRole("button", { name: "Try again" });
    again.focus();
    fireEvent.click(again);
    expect(screen.getByRole("complementary")).toHaveFocus();
    expect(await screen.findByText(/Write the dialect as it is spoken/)).toBeInTheDocument();
  });

  it("says so when the request itself fails", async () => {
    axiosInstance.get.mockRejectedValue(new Error("Network Error"));
    view();
    open();
    expect(await screen.findByText("The guidelines could not be loaded.")).toBeInTheDocument();
  });
});

describe("open or closed", () => {
  it("starts closed, and remembers", async () => {
    ok();
    const { unmount: leave } = view();
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("complementary")).toBeNull();
    open();
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    leave();

    const { unmount: leaveAgain } = view();
    expect(await screen.findByRole("complementary")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close guidelines and shortcuts" }));
    expect(screen.queryByRole("complementary")).toBeNull();
    leaveAgain();

    view();
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("still works when the browser refuses storage", async () => {
    ok();
    const read = jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    const write = jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    view();
    open();
    expect(await screen.findByRole("complementary")).toBeInTheDocument();
    read.mockRestore();
    write.mockRestore();
  });

  it("is a bottom sheet (a dialog) on a phone", async () => {
    setViewportWidth(360);
    ok();
    view();
    open();
    expect(await screen.findByRole("dialog", { name: "Guidelines and shortcuts" })).toBeInTheDocument();
  });
});

describe("keys", () => {
  const onDocument = jest.fn();
  beforeEach(() => {
    onDocument.mockReset();
    document.addEventListener("keydown", onDocument);
  });
  afterEach(() => document.removeEventListener("keydown", onDocument));

  it.each([1280, 360])("pressed inside the panel never reach the document (%spx)", async (width) => {
    setViewportWidth(width);
    ok();
    view();
    open();
    const text = await screen.findByText(/Write the dialect as it is spoken/);
    for (const key of ["y", "1", "Backspace", "u"]) fireEvent.keyDown(text, { key });
    fireEvent.keyDown(text, { key: "Enter", ctrlKey: true });
    fireEvent.keyDown(screen.getByRole("button", { name: "Close guidelines and shortcuts" }), { key: "y" });
    expect(onDocument).not.toHaveBeenCalled();
  });

  it("takes the focus when opened by hand, and Escape closes it and gives the focus back", async () => {
    ok();
    view();
    open();
    const panel = await screen.findByRole("complementary");
    expect(panel).toHaveFocus();
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(toggle()).toHaveFocus();
    expect(onDocument).not.toHaveBeenCalled();
  });

  it("does not take the focus when it was left open", async () => {
    localStorage.setItem("shoonya.guidelines.open", "1");
    ok();
    view();
    await screen.findByRole("complementary");
    expect(document.body).toHaveFocus();
  });
});
