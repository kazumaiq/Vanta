import React from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, History, LogOut, Monitor, Plus, Shield, User as UserIcon } from "lucide-react";
import { api } from "../lib/api.ts";
import { useDashboardRealtime } from "../lib/realtime.ts";
import { useUiStore } from "../store/ui.ts";
import { BrandMark, Button } from "./ui.tsx";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Devices", icon: Monitor },
  { to: "/history", label: "History", icon: History },
  { to: "/settings/security", label: "Security", icon: Shield },
  { to: "/settings/account", label: "Account", icon: UserIcon },
];

export function AppShell() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { setPairModalOpen, pushToast } = useUiStore();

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
      <div className="min-h-dvh bg-[#09090b] flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-[#a1a1aa]">
          <BrandMark size={24} />
          <span>Loading workspace…</span>
        </div>
      </div>
    );
  }

  if (meQuery.isError || !meQuery.data) {
    navigate("/login", { replace: true });
    return null;
  }

  const user = meQuery.data.user;

  return (
    <div className="min-h-dvh bg-[#09090b] text-[#f4f4f6] flex flex-col md:flex-row">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex md:w-60 md:shrink-0 md:flex-col border-r border-[#1f1f26] bg-[#0c0c0f]">
        <div className="h-14 px-4 flex items-center justify-between border-b border-[#1c1c22]">
          <Link to="/dashboard" className="flex items-center gap-2.5">
            <BrandMark size={24} />
            <span className="text-sm font-semibold tracking-[0.14em] text-[#f4f4f6]">VANTA</span>
          </Link>
          <span
            title={`Realtime: ${liveState}`}
            className="inline-flex items-center gap-1.5 text-[11px] text-[#71717a]"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                liveState === "connected"
                  ? "bg-emerald-400"
                  : liveState === "reconnecting"
                    ? "bg-amber-400"
                    : "bg-[#52525b]"
              }`}
            />
          </span>
        </div>

        <div className="p-3">
          <Button
            variant="primary"
            size="sm"
            className="w-full"
            onClick={() => {
              navigate("/dashboard");
              setPairModalOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Pair Device
          </Button>
        </div>

        <nav className="flex-1 px-3 py-1 space-y-0.5" aria-label="Primary">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-[#191920] text-[#f4f4f6] border border-[#282832]"
                    : "text-[#a1a1aa] hover:text-[#f4f4f6] hover:bg-[#141419] border border-transparent"
                }`
              }
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-t border-[#1c1c22] space-y-2">
          <div className="px-2 py-1">
            <p className="text-xs font-medium text-[#e4e4e7] truncate">{user.name}</p>
            <p className="text-[11px] text-[#71717a] truncate">{user.email}</p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start"
            onClick={() => logoutMutation.mutate()}
            disabled={logoutMutation.isPending}
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </Button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="md:hidden sticky top-0 z-30 safe-top bg-[#0c0c0f]/95 backdrop-blur border-b border-[#1f1f26]">
        <div className="h-14 px-4 flex items-center justify-between">
          <Link to="/dashboard" className="flex items-center gap-2">
            <BrandMark size={22} />
            <span className="text-xs font-semibold tracking-[0.16em]">VANTA</span>
          </Link>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] text-[#a1a1aa]">
              <Activity className="h-3 w-3 text-emerald-400" />
              {liveState === "connected" ? "Live" : "Syncing"}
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
              Pair
            </Button>
          </div>
        </div>
      </header>

      {/* Main workspace */}
      <main className="flex-1 min-w-0 pb-20 md:pb-8">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-6">
          <Outlet />
        </div>
      </main>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 safe-bottom bg-[#0c0c0f]/95 backdrop-blur border-t border-[#1f1f26]"
      >
        <div className="grid grid-cols-4 h-16">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  isActive ? "text-violet-400" : "text-[#71717a]"
                }`
              }
            >
              <Icon className="h-5 w-5" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
