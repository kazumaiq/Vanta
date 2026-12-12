import React, { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppShell } from "./components/AppShell.tsx";
import { BrandMark, ToastViewport } from "./components/ui.tsx";

const LandingPage = lazy(() => import("./pages/LandingPage.tsx"));
const LoginPage = lazy(() => import("./pages/LoginPage.tsx"));
const RegisterPage = lazy(() => import("./pages/RegisterPage.tsx"));
const DashboardPage = lazy(() => import("./pages/DashboardPage.tsx"));
const DeviceDetailsPage = lazy(() => import("./pages/DeviceDetailsPage.tsx"));
const RemoteDesktopPage = lazy(() => import("./pages/RemoteDesktopPage.tsx"));
const FileManagerPage = lazy(() => import("./pages/FileManagerPage.tsx"));
const MonitoringPage = lazy(() => import("./pages/MonitoringPage.tsx"));
const ConnectionHistoryPage = lazy(() => import("./pages/ConnectionHistoryPage.tsx"));
const SecuritySettingsPage = lazy(() => import("./pages/SecuritySettingsPage.tsx"));
const AccountSettingsPage = lazy(() => import("./pages/AccountSettingsPage.tsx"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
    },
  },
});

function RouteFallback() {
  return (
    <div className="min-h-dvh bg-[#09090b] flex items-center justify-center">
      <div className="flex items-center gap-2.5 text-xs text-[#71717a]">
        <BrandMark size={22} />
        <span>Loading…</span>
      </div>
    </div>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />

            <Route element={<AppShell />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/devices/:id" element={<DeviceDetailsPage />} />
              <Route path="/devices/:id/desktop" element={<RemoteDesktopPage />} />
              <Route path="/devices/:id/files" element={<FileManagerPage />} />
              <Route path="/devices/:id/monitoring" element={<MonitoringPage />} />
              <Route path="/history" element={<ConnectionHistoryPage />} />
              <Route path="/settings/security" element={<SecuritySettingsPage />} />
              <Route path="/settings/account" element={<AccountSettingsPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        <ToastViewport />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
