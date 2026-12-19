import { screen } from "@testing-library/react";
import PageLoader from "./PageLoader";
import renderWithProviders from "../../../../test-utils/renderWithProviders";

// One announcement: the status carries the words; the spinner is decoration and is hidden from assistive technology.
test("announces Loading as one status by default", () => {
  renderWithProviders(<PageLoader />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading");
  expect(screen.queryByRole("progressbar")).toBeNull();
  expect(screen.getByRole("progressbar", { hidden: true })).toHaveAttribute("aria-hidden", "true");
  expect(screen.getAllByText("Loading")).toHaveLength(1);
});

test("the label is the one status text", () => {
  renderWithProviders(<PageLoader label="Checking access" />);
  expect(screen.getByRole("status")).toHaveTextContent("Checking access");
  expect(screen.queryByRole("progressbar", { name: "Checking access" })).toBeNull();
  expect(screen.getAllByText("Checking access")).toHaveLength(1);
});
