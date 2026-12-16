import { render, screen, within } from "@testing-library/react";
import AuthShell from "./AuthShell";

describe("AuthShell", () => {
  it("renders the title as the page heading inside main", () => {
    render(
      <AuthShell title="Forgot password?" subtitle="We will email you a link.">
        <button type="button">Send link</button>
      </AuthShell>
    );

    const main = screen.getByRole("main");
    const heading = within(main).getByRole("heading", {
      level: 1,
      name: "Forgot password?",
    });
    expect(heading).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(within(main).getByText("We will email you a link.")).toBeInTheDocument();
    expect(within(main).getByRole("button", { name: "Send link" })).toBeInTheDocument();
  });

  it("the product name links back to the landing page", () => {
    render(<AuthShell title="Sign up" />);

    const link = screen.getByRole("link", { name: "Shoonya" });
    expect(link).toHaveAttribute("href", "#/");
    // The product name is the banner, outside the main landmark.
    expect(within(screen.getByRole("banner")).getByRole("link", { name: "Shoonya" })).toBe(link);
    expect(within(screen.getByRole("main")).queryByRole("link", { name: "Shoonya" })).toBeNull();
  });
});
