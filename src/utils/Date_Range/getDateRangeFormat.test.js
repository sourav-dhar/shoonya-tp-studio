import { addDays, endOfDay, startOfDay } from "date-fns";
import { createStaticRanges, defaultInputRanges, modifiedStaticRanges } from "./getDateRangeFormat";

const [upToToday, startingToday] = defaultInputRanges;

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

test("a static range is selected when the picked days are its days", () => {
  const today = modifiedStaticRanges[0];
  const yesterday = modifiedStaticRanges[1];
  const now = new Date();
  expect(today.isSelected({ startDate: startOfDay(now), endDate: endOfDay(now) })).toBe(true);
  expect(yesterday.isSelected({ startDate: startOfDay(now), endDate: endOfDay(now) })).toBe(false);
});

test("createStaticRanges gives each range the selection test", () => {
  const [range] = createStaticRanges([{ label: "Now", range: () => ({ startDate: new Date(), endDate: new Date() }) }]);
  expect(range.isSelected({ startDate: new Date(), endDate: new Date() })).toBe(true);
});

test("days up to today ends today and starts N-1 days back (at least one day)", () => {
  const three = upToToday.range(3);
  expect(three.endDate.getTime()).toBeGreaterThan(startOfDay(new Date()).getTime());
  expect(startOfDay(three.startDate).getTime()).toBe(startOfDay(addDays(new Date(), -2)).getTime());
  expect(startOfDay(upToToday.range(0).startDate).getTime()).toBe(startOfDay(new Date()).getTime());
});

test("days up to today reads its count back from a range", () => {
  const now = new Date();
  expect(upToToday.getCurrentValue({ startDate: addDays(startOfDay(now), -4), endDate: endOfDay(now) })).toBe(5);
  expect(upToToday.getCurrentValue({ startDate: addDays(now, -4), endDate: addDays(now, -1) })).toBe("-");
  expect(upToToday.getCurrentValue({ startDate: undefined, endDate: endOfDay(now) })).toBe("∞");
});

test("days starting today runs N-1 days forward (at least one day) and reads its count back", () => {
  const now = new Date();
  expect(startOfDay(startingToday.range(4).endDate).getTime()).toBe(startOfDay(addDays(now, 3)).getTime());
  expect(startOfDay(startingToday.range(-2).endDate).getTime()).toBe(startOfDay(now).getTime());
  expect(startingToday.getCurrentValue({ startDate: startOfDay(now), endDate: addDays(startOfDay(now), 2) })).toBe(3);
  expect(startingToday.getCurrentValue({ startDate: addDays(now, 1), endDate: addDays(now, 3) })).toBe("-");
  expect(startingToday.getCurrentValue({ startDate: startOfDay(now), endDate: undefined })).toBe("∞");
});
