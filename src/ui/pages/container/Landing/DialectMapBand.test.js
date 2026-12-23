/* eslint-disable testing-library/no-node-access -- the map is drawing: its layers and labels have no accessible role */
import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import DialectMapBand from "./DialectMapBand";
import { BENGALI_END, DURATION } from "./mapView";

const HEADING = "Tripura's languages, place by place";

const realMatchMedia = window.matchMedia;
const reduceMotion = (reduce) => {
  window.matchMedia = (query) => ({
    matches: reduce && query.includes("prefers-reduced-motion"),
    media: query,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  });
};

// The stage is "seen" only when a test says so, and frames run only when a test steps them.
let seen;
let frames;
let now;
const scroll = (inView) => act(() => seen(inView));
const frame = (ms) => {
  now += ms;
  const due = frames;
  frames = [];
  due.forEach((callback) => callback(now));
};
const step = (ms) =>
  act(() => {
    for (let left = ms; left > 0; left -= 40) frame(Math.min(40, left));
  });

const band = () => screen.getByRole("region", { name: HEADING });
const items = () => [...band().querySelectorAll("li[data-dialect]")];
const litNames = () => items().filter((i) => i.dataset.lit === "true").map((i) => i.dataset.dialect);
const chips = () => [...band().querySelectorAll("[data-chip]")];

describe("DialectMapBand", () => {
  beforeEach(() => {
    reduceMotion(false);
    frames = [];
    now = 1000;
    window.requestAnimationFrame = (callback) => frames.push(callback);
    window.cancelAnimationFrame = () => {
      frames = [];
    };
    window.IntersectionObserver = class {
      constructor(callback) {
        seen = (inView) => callback([{ isIntersecting: inView, intersectionRatio: inView ? 0.6 : 0 }]);
      }
      observe() {}
      disconnect() {}
    };
  });

  afterEach(() => {
    window.matchMedia = realMatchMedia;
    delete window.IntersectionObserver;
  });

  it("is a named section with a map that is described in words", () => {
    renderWithProviders(<DialectMapBand />);

    expect(within(band()).getByRole("heading", { level: 2, name: HEADING })).toBeInTheDocument();
    const map = within(band()).getByRole("img");
    expect(map).toHaveAccessibleName(/India.*Tripura/);
    for (const said of [/Sylheti.*north/i, /Khas Bangla.*west/i, /Noakhali.*south/i, /Chittagonian.*far south/i, /approximate/i, /other languages/i]) {
      expect(map).toHaveAccessibleDescription(said);
    }
  });

  it("lists the dialects and the other languages with their rough areas and census shares", () => {
    renderWithProviders(<DialectMapBand />);

    expect(items().map((i) => i.dataset.dialect)).toEqual(["syl", "bn-x-agartala", "oak", "ctg", "bn-x-cumilla"]);
    expect(items()[0]).toHaveTextContent(/Sylheti.*Dharmanagar, Unakoti and northern Dhalai/);
    expect(items()[1]).toHaveTextContent(/Khas Bangla.*Agartala, and Udaipur/);
    expect(items()[2]).toHaveTextContent(/Noakhali.*Sepahijala, South Tripura/);
    expect(items()[3]).toHaveTextContent(/Chittagonian.*far south around Sabroom/);
    expect(items()[4]).toHaveTextContent(/Cumilla.*Not placed on the map/);
    expect(chips().map((c) => c.textContent)).toEqual(["Sylheti", "Khas Bangla", "Noakhali", "Chittagonian"]);
    expect(band()).toHaveTextContent(/Kokborok, 24.2%/);
    expect(band()).toHaveTextContent(/2011 Census/);
    expect(band()).toHaveTextContent(/mostly heard/);
    expect(band()).toHaveTextContent(/approximate/);
    expect(band()).toHaveTextContent("Made with Natural Earth");
    expect(within(within(band()).getByRole("list", { name: "Other languages" })).getAllByRole("listitem")).toHaveLength(14);
  });

  it("waits until it is in view, then lights the dialects one after another", () => {
    renderWithProviders(<DialectMapBand />);
    expect(frames).toHaveLength(0);
    expect(litNames()).toEqual([]);
    expect(band()).toHaveAttribute("data-state", "idle");

    scroll(true);
    expect(band()).toHaveAttribute("data-state", "playing");
    step(4400);
    expect(litNames()).toEqual(["syl"]);
    step(900);
    expect(litNames()).toEqual(["syl", "bn-x-agartala"]);
    step(BENGALI_END - 5300);
    expect(litNames()).toEqual(["syl", "bn-x-agartala", "oak", "ctg"]);
    expect(screen.getByRole("button", { name: "Bengali dialects" })).toHaveAttribute("aria-pressed", "true");
    step(DURATION);
    expect(screen.getByRole("button", { name: "Other languages" })).toHaveAttribute("aria-pressed", "true");
    expect(band()).toHaveAttribute("data-state", "done");
    expect(frames).toHaveLength(0);
  });

  it("pauses, plays on and replays", async () => {
    const user = userEvent.setup();
    renderWithProviders(<DialectMapBand />);
    scroll(true);
    step(4400);

    await user.click(screen.getByRole("button", { name: "Pause the map" }));
    expect(band()).toHaveAttribute("data-state", "paused");
    step(5000);
    expect(litNames()).toEqual(["syl"]);

    await user.click(screen.getByRole("button", { name: "Play the map" }));
    step(DURATION);
    expect(litNames()).toHaveLength(4);
    expect(screen.getByRole("button", { name: "Pause the map" })).toHaveAttribute("aria-disabled", "true");

    await user.click(screen.getByRole("button", { name: "Replay the map" }));
    expect(band()).toHaveAttribute("data-state", "playing");
    expect(litNames()).toEqual([]);
    step(DURATION + 100);
    expect(litNames()).toHaveLength(4);
  });

  it("stops asking for frames while it is out of view, and carries on where it was", () => {
    renderWithProviders(<DialectMapBand />);
    scroll(true);
    step(4400);
    scroll(false);
    expect(frames).toHaveLength(0);
    step(5000);
    scroll(true);
    step(40);
    expect(litNames()).toEqual(["syl"]);
    expect(band()).toHaveAttribute("data-state", "playing");
  });

  it("shows the last picture, still and without controls, when motion is reduced", () => {
    reduceMotion(true);
    renderWithProviders(<DialectMapBand />);

    expect(band()).toHaveAttribute("data-state", "done");
    expect(litNames()).toHaveLength(4);
    expect(chips().map((c) => c.style.opacity)).toEqual(["1", "1", "1", "1"]);
    scroll(true);
    expect(frames).toHaveLength(0);
    expect(within(band()).queryByRole("button", { name: /the map/ })).not.toBeInTheDocument();
    act(() => screen.getByRole("button", { name: "Other languages" }).click());
    expect(chips().map((c) => c.style.opacity)).toEqual(["0", "0", "0", "0"]);
  });

  it("shows the last picture where the browser cannot tell what is in view", () => {
    delete window.IntersectionObserver;
    renderWithProviders(<DialectMapBand />);

    expect(band()).toHaveAttribute("data-state", "done");
    expect(litNames()).toHaveLength(4);
  });
});
