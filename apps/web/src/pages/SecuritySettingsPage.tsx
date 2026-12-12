import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Shield, Trash2 } from "lucide-react";
import { formatRelativeTime } from "@vanta/shared";
import { ApiError, api } from "../lib/api.ts";
import { useUiStore } from "../store/ui.ts";
import { Badge, Button, Card, Input } from "../components/ui.tsx";

export default function SecuritySettingsPage() {
  const qc = useQueryClient();
  const { pushToast } = useUiStore();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const sessionsQuery = useQuery({
    queryKey: ["security-sessions"],
    queryFn: api.listAuthSessions,
  });

  const auditQuery = useQuery({
    queryKey: ["security-audit"],
    queryFn: () => api.listAuditLogs(50),
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => api.revokeAuthSession(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["security-sessions"] });
      pushToast({ title: "Session revoked", tone: "success" });
    },
  });

  const pwMutation = useMutation({
    mutationFn: () => api.changePassword({ currentPassword, newPassword }),
    onSuccess: () => {
      setCurrentPassword("");
      setNewPassword("");
      qc.invalidateQueries({ queryKey: ["security-sessions"] });
      pushToast({
        title: "Password updated",
        description: "Other browser sessions have been signed out.",
        tone: "success",
      });
    },
    onError: (err) =>
      pushToast({
        title: "Password update failed",
        description: err instanceof ApiError ? err.message : undefined,
        tone: "danger",
      }),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Security Settings</h1>
        <p className="mt-1 text-xs text-[#a1a1aa]">
          Manage active browser sessions, update your password, and inspect the security audit log.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Password change */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-violet-400" />
            <h2 className="text-sm font-semibold">Change Password</h2>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              pwMutation.mutate();
            }}
            className="space-y-3"
          >
            <Input
              label="Current password"
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
            <Input
              label="New password"
              type="password"
              autoComplete="new-password"
              required
              placeholder="At least 10 characters with letters & numbers"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <Button type="submit" variant="primary" size="sm" disabled={pwMutation.isPending}>
              {pwMutation.isPending ? "Updating…" : "Update Password"}
            </Button>
          </form>
        </Card>

        {/* Active browser sessions */}
        <Card className="p-5 space-y-4">
          <h2 className="text-sm font-semibold">Active Browser Sessions</h2>
          <div className="divide-y divide-[#1d1d24]">
            {(sessionsQuery.data?.sessions ?? []).map((s) => (
              <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-[#e4e4e7] truncate">
                      {s.ip ?? "Local session"}
                    </span>
                    {s.current && <Badge tone="accent">Current</Badge>}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#71717a] truncate">
                    {s.userAgent ?? "Browser"} · Signed in {formatRelativeTime(s.createdAt)}
                  </p>
                </div>
                {!s.current && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => revokeMutation.mutate(s.id)}
                    aria-label="Revoke session"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-red-400" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Audit log */}
      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Security Audit Log</h2>
        <div className="divide-y divide-[#1c1c22]">
          {(auditQuery.data?.logs ?? []).map((log) => (
            <div
              key={log.id}
              className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="flex items-center gap-2.5">
                <Badge tone="neutral">{log.action}</Badge>
                {log.ip && <span className="font-mono text-[#71717a]">{log.ip}</span>}
              </div>
              <span className="text-[#71717a]">{formatRelativeTime(log.createdAt)}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
