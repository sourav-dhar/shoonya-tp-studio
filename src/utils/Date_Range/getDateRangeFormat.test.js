import { addDays, endOfDay, startOfDay } from "date-fns";

// The module fixes "today" when it is imported, so the clock is frozen before it is loaded: Wednesday 16 Dec 2026, noon.
const NOW = new Date(2026, 11, 16, 12, 0, 0);
const day = (y, m, d) => startOfDay(new Date(y, m - 1, d)).getTime();

let createStaticRanges;
let defaultInputRanges;
let modifiedStaticRanges;

beforeAll(() => {
  jest.useFakeTimers("modern");
  jest.setSystemTime(NOW);
  jest.isolateModules(() => {
    ({ createStaticRanges, defaultInputRanges, modifiedStaticRanges } = require("./getDateRangeFormat"));
  });
});

afterAll(() => {
  jest.useRealTimers();
});

const byLabel = (label) => modifiedStaticRanges.find((range) => range.label === label);

test("the static ranges, in the order the date picker lists them", () => {
  expect(modifiedStaticRanges.map((range) => range.label)).toEqual([
    "Today",
    "Yesterday",
    "This Week",
    "Last Week",
    "This Month",
    "Last Month",
  ]);
});

test("the static ranges cover the days the labels say (weeks start on Monday)", () => {
  const span = (label) => {
    const { startDate, endDate } = byLabel(label).range();
    return [startOfDay(startDate).getTime(), startOfDay(endDate).getTime()];
  };
  expect(span("Today")).toEqual([day(2026, 12, 16), day(2026, 12, 16)]);
  expect(span("Yesterday")).toEqual([day(2026, 12, 15), day(2026, 12, 15)]);
  expect(span("This Week")).toEqual([day(2026, 12, 14), day(2026, 12, 20)]);
  expect(span("Last Week")).toEqual([day(2026, 12, 7), day(2026, 12, 13)]);
  expect(span("This Month")).toEqual([day(2026, 12, 1), day(2026, 12, 31)]);
  expect(span("Last Month")).toEqual([day(2026, 11, 1), day(2026, 11, 30)]);
});

test("a static range is selected when the picked days are its days", () => {
  expect(byLabel("Today").isSelected({ startDate: startOfDay(NOW), endDate: endOfDay(NOW) })).toBe(true);
  expect(byLabel("Yesterday").isSelected({ startDate: startOfDay(NOW), endDate: endOfDay(NOW) })).toBe(false);
});

test("createStaticRanges gives each range the selection test", () => {
  const [range] = createStaticRanges([{ label: "Now", range: () => ({ startDate: NOW, endDate: NOW }) }]);
  expect(range.isSelected({ startDate: NOW, endDate: NOW })).toBe(true);
});

describe("days up to today", () => {
  const input = () => defaultInputRanges[0];

  test("ends today and starts N-1 days back (at least one day)", () => {
    const three = input().range(3);
    expect(endOfDay(three.endDate).getTime()).toBe(endOfDay(NOW).getTime());
    expect(startOfDay(three.startDate).getTime()).toBe(day(2026, 12, 14));
    expect(startOfDay(input().range(0).startDate).getTime()).toBe(day(2026, 12, 16));
  });

  test("reads its count back from a range", () => {
    expect(input().getCurrentValue({ startDate: addDays(startOfDay(NOW), -4), endDate: endOfDay(NOW) })).toBe(5);
    expect(input().getCurrentValue({ startDate: addDays(NOW, -4), endDate: addDays(NOW, -1) })).toBe("-");
    expect(input().getCurrentValue({ startDate: undefined, endDate: endOfDay(NOW) })).toBe("∞");
  });
});

describe("days starting today", () => {
  const input = () => defaultInputRanges[1];

  test("runs N-1 days forward (at least one day)", () => {
    expect(startOfDay(input().range(4).endDate).getTime()).toBe(day(2026, 12, 19));
    expect(startOfDay(input().range(-2).endDate).getTime()).toBe(day(2026, 12, 16));
  });

  test("reads its count back from a range", () => {
    expect(input().getCurrentValue({ startDate: startOfDay(NOW), endDate: addDays(startOfDay(NOW), 2) })).toBe(3);
    expect(input().getCurrentValue({ startDate: addDays(NOW, 1), endDate: addDays(NOW, 3) })).toBe("-");
    expect(input().getCurrentValue({ startDate: startOfDay(NOW), endDate: undefined })).toBe("∞");
  });
});
