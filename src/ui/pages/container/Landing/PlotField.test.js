import { useState } from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { LANGUAGES } from "./landingData";
import PlotField from "./PlotField";
import LanguageDetail from "./LanguageDetail";

const kokborok = LANGUAGES[0];
const chakma = LANGUAGES[1];

const mockReducedMotion = (reduce) => {
  window.matchMedia = (query) => ({
    matches: reduce && query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
};

afterEach(() => {
  delete window.matchMedia;
});

function Harness() {
  const [code, setCode] = useState(null);
  const language = LANGUAGES.find((l) => l.code === code);
  return (
    <>
      <PlotField languages={LANGUAGES} selectedCode={code} onSelect={setCode} />
      {language && <LanguageDetail language={language} onClose={() => setCode(null)} />}
    </>
  );
}

describe("PlotField", () => {
  it("renders 14 plots with accessible names", () => {
    renderWithProviders(
      <PlotField languages={LANGUAGES} selectedCode={null} onSelect={() => {}} />
    );
    const group = screen.getByRole("group", { name: "Languages" });
    expect(group).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(14);
    expect(screen.getByRole("button", { name: /Kokborok, 6,?724 items/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Chakma, no data yet/ })).toBeInTheDocument();
  });

  it("sets each label in its own script with the right lang", () => {
    renderWithProviders(
      <PlotField languages={LANGUAGES} selectedCode={null} onSelect={() => {}} />
    );
    expect(screen.getByText(kokborok.nativeName)).toHaveAttribute("lang", "bn");
    expect(screen.getByText(chakma.nativeName)).toHaveAttribute("lang", "ccp");
    expect(screen.getByText("Mizo")).toHaveAttribute("lang", "en");
  });

  it("Enter selects a plot", async () => {
    const user = userEvent.setup();
    const onSelect = jest.fn();
    renderWithProviders(
      <PlotField languages={LANGUAGES} selectedCode={null} onSelect={onSelect} />
    );
    await user.tab();
    await user.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalledWith("trp");
  });

  it("Space selects a plot", async () => {
    const user = userEvent.setup();
    const onSelect = jest.fn();
    renderWithProviders(
      <PlotField languages={LANGUAGES} selectedCode={null} onSelect={onSelect} />
    );
    await user.tab();
    await user.keyboard(" ");
    expect(onSelect).toHaveBeenCalledWith("trp");
  });

  it("selected plot has aria-pressed true", () => {
    renderWithProviders(
      <PlotField languages={LANGUAGES} selectedCode="trp" onSelect={() => {}} />
    );
    expect(screen.getByRole("button", { name: /Kokborok/ })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("button", { name: /Chakma/ })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
  });

  it("reduced motion disables the fill animation", () => {
    mockReducedMotion(true);
    const { unmount } = renderWithProviders(
      <PlotField languages={LANGUAGES} selectedCode={null} onSelect={() => {}} />
    );
    expect(screen.getByRole("button", { name: /Kokborok/ })).toHaveAttribute(
      "data-animated",
      "false"
    );
    unmount();

    mockReducedMotion(false);
    renderWithProviders(
      <PlotField languages={LANGUAGES} selectedCode={null} onSelect={() => {}} />
    );
    expect(screen.getByRole("button", { name: /Kokborok/ })).toHaveAttribute(
      "data-animated",
      "true"
    );
  });
});

describe("LanguageDetail", () => {
  it("shows the real Kokborok counts", () => {
    renderWithProviders(<LanguageDetail language={kokborok} onClose={() => {}} />);
    expect(screen.getByRole("region", { name: "Kokborok" })).toBeInTheDocument();
    expect(screen.getByText(/2,514/)).toBeInTheDocument();
    expect(screen.getByText(/4,210/)).toBeInTheDocument();
  });

  it("shows the empty line for an unfilled language", () => {
    renderWithProviders(<LanguageDetail language={chakma} onClose={() => {}} />);
    expect(
      screen.getByText("No data yet. Be the first to annotate this language.")
    ).toBeInTheDocument();
  });

  it("Escape closes the detail", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    renderWithProviders(<LanguageDetail language={kokborok} onClose={onClose} />);
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("the Close button closes the detail", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    renderWithProviders(<LanguageDetail language={kokborok} onClose={onClose} />);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closing the detail returns focus to its plot", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    const plot = screen.getByRole("button", { name: /Kokborok/ });
    await user.tab();
    expect(plot).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("region", { name: "Kokborok" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(plot).toHaveFocus();
  });
});
