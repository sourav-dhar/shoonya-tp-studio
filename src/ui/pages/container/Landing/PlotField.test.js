import { useState } from "react";
import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { LANGUAGES } from "./landingData";
import PlotField from "./PlotField";
import LanguageDetail from "./LanguageDetail";
import ContourField from "./ContourField";
import { DIALECT_SHAPES, SHAPES } from "./plotShapes";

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
      <PlotField
        languages={LANGUAGES}
        selectedCode={code}
        onSelect={setCode}
        onEscape={() => setCode(null)}
      />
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
    expect(screen.getByRole("button", { name: /Chakma, open for the first annotators/ })).toBeInTheDocument();
  });

  it("tags each label by language and script, never as Bengali", () => {
    renderWithProviders(
      <PlotField languages={LANGUAGES} selectedCode={null} onSelect={() => {}} />
    );
    expect(screen.getByText(kokborok.nativeName)).toHaveAttribute("lang", "trp-Beng");
    expect(screen.getByText("ককবরক")).not.toHaveAttribute("lang", "bn");
    expect(screen.getByText("বিষ্ণুপ্রিয়া")).toHaveAttribute("lang", "bpy-Beng");
    expect(screen.getByText(chakma.nativeName)).toHaveAttribute("lang", "ccp-Cakm");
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

describe("signature interaction: pressing a plot lifts its sheet and fills the territory", () => {
  const plot = (name) => screen.getByRole("button", { name });

  it("only the pressed plot is lifted, and an empty one fills into its invitation state", () => {
    renderWithProviders(
      <PlotField languages={LANGUAGES} selectedCode="ccp" onSelect={() => {}} />
    );
    expect(plot(/Chakma/)).toHaveAttribute("data-lifted", "true");
    expect(plot(/Chakma/)).toHaveAttribute("data-territory", "invited");
    expect(plot(/Mizo/)).toHaveAttribute("data-lifted", "false");
    expect(plot(/Mizo/)).toHaveAttribute("data-territory", "open");
    // Kokborok keeps its vermilion whether pressed or not.
    expect(plot(/Kokborok/)).toHaveAttribute("data-territory", "data");
  });

  it("an unpressed empty plot stays open water", () => {
    renderWithProviders(
      <PlotField languages={LANGUAGES} selectedCode={null} onSelect={() => {}} />
    );
    expect(plot(/Chakma/)).toHaveAttribute("data-territory", "open");
    expect(plot(/Chakma/)).toHaveAttribute("data-lifted", "false");
  });

  it("is an instant state change under reduced motion", () => {
    mockReducedMotion(true);
    renderWithProviders(
      <PlotField languages={LANGUAGES} selectedCode="ccp" onSelect={() => {}} />
    );
    // The state is set, and no transition or animation is attached to it.
    expect(plot(/Chakma/)).toHaveAttribute("data-lifted", "true");
    expect(plot(/Chakma/)).toHaveAttribute("data-animated", "false");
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
      screen.getByText(
        "Waiting for its first annotators. Nothing is annotated in this language yet, so you could be the first."
      )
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

  it("lets a long name wrap inside the detail, beside Close", () => {
    renderWithProviders(<LanguageDetail language={chakma} onClose={() => {}} />);
    expect(screen.getByRole("heading", { level: 3 })).toHaveStyle({
      overflowWrap: "anywhere",
      minWidth: "0",
    });
  });

  it("tags the detail heading by language, never as Bengali", () => {
    renderWithProviders(<LanguageDetail language={kokborok} onClose={() => {}} />);
    expect(screen.getByText(kokborok.nativeName)).toHaveAttribute("lang", "trp-Beng");
    expect(screen.getByText(kokborok.nativeName)).not.toHaveAttribute("lang", "bn");
  });

  it("returns focus to the plot even when a click does not focus it (Safari)", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    const plot = screen.getByRole("button", { name: /Kokborok/ });
    // fireEvent.click does not move focus, like a button click in Safari.
    fireEvent.click(plot);
    expect(screen.getByRole("region", { name: "Kokborok" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(plot).toHaveFocus();
  });

  it("returns focus to the second plot after switching while the panel is open", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    const first = screen.getByRole("button", { name: /Kokborok/ });
    const second = screen.getByRole("button", { name: /Chakma/ });
    await user.tab();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("region", { name: "Kokborok" })).toBeInTheDocument();
    fireEvent.click(second);
    expect(screen.getByRole("region", { name: "Chakma" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(second).toHaveFocus();
    expect(first).not.toHaveFocus();
  });
});

const parseShape = (d) => {
  const subpaths = d.split(/(?=M)/).filter(Boolean);
  const points = (sub) =>
    (sub.match(/-?\d+(\.\d+)?/g) || []).map(Number).reduce((acc, n, i, all) => {
      if (i % 2 === 0) acc.push([n, all[i + 1]]);
      return acc;
    }, []);
  const all = subpaths.flatMap(points);
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const vertices = (sub) => (sub.match(/[MLQ]/g) || []).length;
  return {
    subpaths,
    mainVertices: vertices(subpaths[0]),
    aspect: (Math.max(...xs) - Math.min(...xs)) / (Math.max(...ys) - Math.min(...ys)),
  };
};

describe("plot shapes", () => {
  it("has 14 distinct, closed shapes with 9 to 14 vertices", () => {
    expect(SHAPES).toHaveLength(14);
    expect(new Set(SHAPES).size).toBe(14);
    SHAPES.forEach((d) => {
      const { subpaths, mainVertices } = parseShape(d);
      expect(subpaths.every((sub) => sub.trim().endsWith("Z"))).toBe(true);
      expect(mainVertices).toBeGreaterThanOrEqual(9);
      expect(mainVertices).toBeLessThanOrEqual(14);
    });
  });

  it("no two shapes share a bounding-box aspect ratio (to 0.05), so bubbles cannot return", () => {
    const rounded = SHAPES.map((d) => Math.round(parseShape(d).aspect / 0.05));
    expect(new Set(rounded).size).toBe(14);
  });

  it("includes tall, wide and roughly square silhouettes", () => {
    const aspects = SHAPES.map((d) => parseShape(d).aspect);
    expect(Math.min(...aspects)).toBeLessThan(0.65);
    expect(Math.max(...aspects)).toBeGreaterThan(1.7);
  });
});

describe("dialect plot shapes", () => {
  it("has 5 closed shapes of 9 to 14 vertices, none repeating a language plot", () => {
    expect(DIALECT_SHAPES).toHaveLength(5);
    expect(new Set([...SHAPES, ...DIALECT_SHAPES]).size).toBe(19);
    DIALECT_SHAPES.forEach((d) => {
      const { subpaths, mainVertices } = parseShape(d);
      expect(subpaths.every((sub) => sub.trim().endsWith("Z"))).toBe(true);
      expect(mainVertices).toBeGreaterThanOrEqual(9);
      expect(mainVertices).toBeLessThanOrEqual(14);
    });
  });
});

// The rings are aria-hidden SVG with no role, so Testing Library cannot query them.
/* eslint-disable testing-library/no-container, testing-library/no-node-access */
describe("ContourField", () => {
  it("is decorative and made of irregular rings, not one ring scaled", () => {
    const { container } = renderWithProviders(<ContourField />);
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    const paths = [...svg.querySelectorAll("path")];
    expect(paths.length).toBeGreaterThanOrEqual(8);
    expect(new Set(paths.map((p) => p.getAttribute("d"))).size).toBe(paths.length);
    expect(paths.some((p) => p.hasAttribute("transform"))).toBe(false);
  });
});
