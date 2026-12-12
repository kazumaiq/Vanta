import React from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import LandingPage from "../../apps/web/src/pages/LandingPage.tsx";
import LoginPage from "../../apps/web/src/pages/LoginPage.tsx";
import RegisterPage from "../../apps/web/src/pages/RegisterPage.tsx";
import { MetricBar, SparklineChart } from "../../apps/web/src/components/ui.tsx";

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Web components & pages", () => {
  it("renders VANTA landing page brand positioning", () => {
    wrap(<LandingPage />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent(/REMOTE ACCESS\./i);
    expect(h1).toHaveTextContent(/WITHOUT LIMITS\./i);
    expect(screen.getByRole("link", { name: /Create Free Account/i })).toBeInTheDocument();
  });

  it("renders accessible login and registration forms", () => {
    const { unmount } = wrap(<LoginPage />);
    expect(screen.getByLabelText(/Email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Password/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Sign in/i })).toBeInTheDocument();
    unmount();

    wrap(<RegisterPage />);
    expect(screen.getByLabelText(/Full name/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Create account/i })).toBeInTheDocument();
  });

  it("renders MetricBar and SparklineChart with ARIA labels", () => {
    wrap(
      <div>
        <MetricBar label="CPU" valueText="34.5%" percent={34.5} />
        <SparklineChart values={[10, 25, 40, 32]} label="CPU history" />
      </div>,
    );
    expect(screen.getByText("34.5%")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "CPU history" })).toBeInTheDocument();
  });
});
