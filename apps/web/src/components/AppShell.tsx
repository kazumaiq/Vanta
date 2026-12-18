import React from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, History, LogOut, Monitor, Plus, Shield, User as UserIcon } from "lucide-react";
import { api } from "../lib/api.ts";
import { useT } from "../lib/i18n.ts";
import { useDashboardRealtime } from "../lib/realtime.ts";
import { useUiStore } from "../store/ui.ts";
import { BrandMark, Button, LanguageSwitcher } from "./ui.tsx";

export function AppShell() {
  const { t } = useT();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { setPairModalOpen, pushToast } = useUiStore();

  const navItems = [
    { to: "/dashboard", label: t.nav.devices, icon: Monitor },
    { to: "/history", label: t.nav.history, icon: History },
    { to: "/settings/security", label: t.nav.security, icon: Shield },
    { to: "/settings/account", label: t.nav.account, icon: UserIcon },
  ];

  const meQuery = useQuery({
    queryKey: ["me"],
    queryFn: api.me,
    retry: false,
  });

  const liveState = useDashboardRealtime(meQuery.isSuccess);

  const logoutMutation = useMutation({
    mutationFn: api.logout,
    onSuccess: () => {
      qc.clear();
      navigate("/login", { replace: true });
    },
    onError: () => pushToast({ title: "Sign out failed", tone: "danger" }),
  });

  if (meQuery.isLoading) {
    return (
      <div className="min-h-dvh bg-[#070709] flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-[#a1a1aa]">
          <BrandMark size={24} />
          <span>{t.nav.loadingWorkspace}</span>
        </div>
      </div>
    );
  }

  if (meQuery.isError || !meQuery.data) {
    navigate("/login", { replace: true });
    return null;
  }

  const user = meQuery.data.user;
  const initials = (user.name || user.email || "V")
    .split(/[\s.@]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <div className="min-h-dvh bg-[#050507] text-[#f5f5f7] flex flex-col md:flex-row">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex md:w-[264px] md:shrink-0 md:flex-col border-r border-white/[0.06] bg-[#08080c] relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 h-56 w-56 rounded-full bg-violet-600/10 blur-3xl"
        />
        <div className="relative h-16 px-4 flex items-center justify-between border-b border-white/[0.06]">
          <Link to="/dashboard" className="flex items-center gap-2.5 group">
            <BrandMark size={26} />
            <span className="text-sm font-semibold tracking-[0.2em] text-[#f5f5f7] group-hover:text-white transition-colors">
              VANTA
            </span>
          </Link>
          <span
            title={`Realtime: ${liveState}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.07] bg-white/[0.03] px-2 py-0.5 text-[10px] font-mono text-[#a1a1aa]"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                liveState === "connected"
                  ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]"
                  : liveState === "reconnecting"
                    ? "bg-amber-400"
                    : "bg-[#52525b]"
              }`}
            />
            {liveState === "connected" ? t.nav.live : t.nav.syncing}
          </span>
        </div>

        <div className="relative p-3.5">
          <Button
            variant="primary"
            size="sm"
            className="w-full h-9 rounded-xl font-medium"
            onClick={() => {
              navigate("/dashboard");
              setPairModalOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            {t.nav.pairDevice}
          </Button>
        </div>

        <nav className="relative flex-1 px-3 py-1 space-y-1" aria-label="Primary">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `relative flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-all ${
                  isActive
                    ? "bg-white/[0.06] text-white border border-white/[0.09] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)]"
                    : "text-[#8e8e9a] hover:text-[#f4f4f6] hover:bg-white/[0.03] border border-transparent"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-violet-400"
                    />
                  )}
                  <Icon className={`h-4 w-4 ${isActive ? "text-violet-300" : ""}`} />
                  {label}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="relative p-3.5 border-t border-white/[0.06] space-y-2.5 bg-[#07070b]">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500/25 to-indigo-500/20 border border-violet-400/25 text-xs font-semibold text-violet-200">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#f4f4f6] truncate">{user.name}</p>
                <p className="text-[11px] text-[#7e7e8a] truncate">{user.email}</p>
              </div>
            </div>
            <LanguageSwitcher />
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-[#8e8e9a] hover:text-red-300"
            onClick={() => logoutMutation.mutate()}
            disabled={logoutMutation.isPending}
          >
            <LogOut className="h-3.5 w-3.5" />
            {t.nav.signOut}
          </Button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="md:hidden sticky top-0 z-30 safe-top bg-[#07070b]/90 backdrop-blur-xl border-b border-white/[0.06]">
        <div className="h-14 px-4 flex items-center justify-between gap-2">
          <Link to="/dashboard" className="flex items-center gap-2">
            <BrandMark size={22} />
            <span className="text-xs font-semibold tracking-[0.18em]">VANTA</span>
          </Link>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.07] bg-white/[0.03] px-2 py-0.5 text-[11px] text-[#a1a1aa]">
              <Activity className="h-3 w-3 text-emerald-400" />
              {liveState === "connected" ? t.nav.live : t.nav.syncing}
            </span>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                navigate("/dashboard");
                setPairModalOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              {t.nav.pairShort}
            </Button>
          </div>
        </div>
      </header>

      {/* Main workspace */}
      <main className="flex-1 min-w-0 pb-24 md:pb-10">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-7">
          <Outlet />
        </div>
      </main>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 safe-bottom bg-[#08080c]/92 backdrop-blur-xl border-t border-white/[0.07]"
      >
        <div className="grid grid-cols-4 h-16">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  isActive ? "text-violet-300" : "text-[#7e7e8a]"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 inset-x-6 h-[2px] rounded-b-full bg-violet-400"
                    />
                  )}
                  <Icon className="h-5 w-5" />
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
