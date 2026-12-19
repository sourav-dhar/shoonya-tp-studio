import { screen } from "@testing-library/react";
import PageLoader from "./PageLoader";
import renderWithProviders from "../../../../test-utils/renderWithProviders";

test("announces Loading as a status by default", () => {
  renderWithProviders(<PageLoader />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading");
  expect(screen.getByRole("progressbar", { name: "Loading" })).toBeInTheDocument();
});

test("the label is the text and the spinner's name", () => {
  renderWithProviders(<PageLoader label="Checking access" />);
  expect(screen.getByRole("status")).toHaveTextContent("Checking access");
  expect(screen.getByRole("progressbar", { name: "Checking access" })).toBeInTheDocument();
});
