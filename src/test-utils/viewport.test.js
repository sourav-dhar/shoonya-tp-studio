import { act, render, screen } from "@testing-library/react";
import { useMediaQuery } from "@mui/material";
import themeDefault from "../ui/theme/theme";
import { setViewportWidth, resetViewport } from "./viewport";

const Probe = () => <p>{String(useMediaQuery(themeDefault.breakpoints.down("md")))}</p>;

afterEach(() => resetViewport());

test("useMediaQuery follows setViewportWidth", async () => {
  setViewportWidth(390);
  render(<Probe />);
  expect(await screen.findByText("true")).toBeInTheDocument();
});

test("useMediaQuery follows a later setViewportWidth", async () => {
  setViewportWidth(1440);
  render(<Probe />);
  await screen.findByText("false");
  act(() => setViewportWidth(390));
  expect(await screen.findByText("true")).toBeInTheDocument();
  act(() => setViewportWidth(1440));
  expect(await screen.findByText("false")).toBeInTheDocument();
});

test("the width is on window.innerWidth and a resize event is sent", () => {
  const seen = [];
  const listener = () => seen.push(window.innerWidth);
  window.addEventListener("resize", listener);
  setViewportWidth(390);
  setViewportWidth(1440);
  window.removeEventListener("resize", listener);
  expect(seen).toEqual([390, 1440]);
});

test("parses the spaced query Modal.jsx uses", () => {
  setViewportWidth(700);
  expect(window.matchMedia("(max-width: 768px)").matches).toBe(true);
  expect(window.matchMedia("(max-width:600px)").matches).toBe(false);
});

test("min-width, max-width, @media and `and` combine", () => {
  setViewportWidth(700);
  expect(window.matchMedia("(min-width:600px)").matches).toBe(true);
  expect(window.matchMedia("@media (min-width:600px) and (max-width:899.95px)").matches).toBe(true);
  expect(window.matchMedia("(min-width: 900px) and (max-width: 1200px)").matches).toBe(false);
  expect(window.matchMedia("screen and (min-width:600px)").matches).toBe(true);
});

test("a feature the helper does not know is false", () => {
  setViewportWidth(700);
  expect(window.matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(false);
  expect(window.matchMedia("(hover: hover)").matches).toBe(false);
});

test("listeners hear only a change of their own result, by both APIs, until removed", () => {
  setViewportWidth(1440);
  const narrow = window.matchMedia("(max-width:600px)");
  const wide = window.matchMedia("(min-width:600px)");
  const legacy = jest.fn();
  const modern = jest.fn();
  const wideHeard = jest.fn();
  narrow.addListener(legacy);
  narrow.addEventListener("change", modern);
  wide.addEventListener("change", wideHeard);
  setViewportWidth(1200);
  expect(legacy).not.toHaveBeenCalled();
  setViewportWidth(390);
  expect(legacy).toHaveBeenCalledTimes(1);
  expect(modern).toHaveBeenCalledTimes(1);
  expect(modern).toHaveBeenCalledWith(expect.objectContaining({ matches: true, media: "(max-width:600px)" }));
  expect(wideHeard).toHaveBeenCalledTimes(1);
  narrow.removeListener(legacy);
  narrow.removeEventListener("change", modern);
  setViewportWidth(1440);
  expect(legacy).toHaveBeenCalledTimes(1);
  expect(modern).toHaveBeenCalledTimes(1);
});

test("resetViewport removes the installed matchMedia and restores innerWidth", () => {
  const width = window.innerWidth;
  setViewportWidth(390);
  resetViewport();
  expect(window.matchMedia).toBeUndefined();
  expect(window.innerWidth).toBe(width);
});

test("resetViewport drops the listeners of the last test", () => {
  setViewportWidth(1440);
  const heard = jest.fn();
  window.matchMedia("(max-width:600px)").addListener(heard);
  resetViewport();
  setViewportWidth(390);
  expect(heard).not.toHaveBeenCalled();
});
