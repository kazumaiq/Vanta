import React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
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
  it("renders VANTA landing page in Russian by default and switches to English", () => {
    wrap(<LandingPage />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent(/УДАЛЁННЫЙ ДОСТУП\./i);
    expect(h1).toHaveTextContent(/БЕЗ ГРАНИЦ\./i);

    const enButtons = screen.getAllByRole("button", { name: "EN" });
    fireEvent.click(enButtons[0]!);
    expect(h1).toHaveTextContent(/REMOTE ACCESS\./i);
    expect(h1).toHaveTextContent(/WITHOUT LIMITS\./i);

    // Switch back to Russian default
    const ruButtons = screen.getAllByRole("button", { name: "RU" });
    fireEvent.click(ruButtons[0]!);
    expect(h1).toHaveTextContent(/УДАЛЁННЫЙ ДОСТУП\./i);
  });

  it("renders Google OAuth CTA and email auth forms", () => {
    const { unmount } = wrap(<LoginPage />);
    expect(screen.getByRole("link", { name: /Продолжить через Google/i })).toHaveAttribute(
      "href",
      "/api/v1/auth/google",
    );
    expect(screen.getByLabelText(/Электронная почта/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Пароль/i)).toBeInTheDocument();
    unmount();

    wrap(<RegisterPage />);
    expect(screen.getByRole("link", { name: /Продолжить через Google/i })).toHaveAttribute(
      "href",
      "/api/v1/auth/google",
    );
    expect(screen.getByLabelText(/Имя/i)).toBeInTheDocument();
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
