import React, { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, ArrowLeft, FolderOpen, History, Monitor, Pencil, Trash2 } from "lucide-react";
import { formatBytes, formatDuration, formatPercent, formatRelativeTime } from "@vanta/shared";
import { api } from "../lib/api.ts";
import { useUiStore } from "../store/ui.ts";
import { Badge, Button, Card, Input, MetricBar, Modal } from "../components/ui.tsx";

export default function DeviceDetailsPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { pushToast } = useUiStore();

  const [renameOpen, setRenameOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [unpairOpen, setUnpairOpen] = useState(false);

  const query = useQuery({
    queryKey: ["device", id],
    queryFn: () => api.getDevice(id),
    enabled: Boolean(id),
    refetchInterval: 15000,
  });

  const renameMutation = useMutation({
    mutationFn: () => api.renameDevice(id, newName),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["device", id] });
      qc.invalidateQueries({ queryKey: ["devices"] });
      setRenameOpen(false);
      pushToast({ title: "Device renamed", tone: "success" });
    },
    onError: (err) =>
      pushToast({
        title: "Rename failed",
        description: err instanceof Error ? err.message : undefined,
        tone: "danger",
      }),
  });

  const unpairMutation = useMutation({
    mutationFn: () => api.unpairDevice(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["devices"] });
      pushToast({ title: "Device unpaired and credentials revoked", tone: "success" });
      navigate("/dashboard", { replace: true });
    },
    onError: (err) =>
      pushToast({
        title: "Unpair failed",
        description: err instanceof Error ? err.message : undefined,
        tone: "danger",
      }),
  });

  if (query.isLoading) {
    return <div className="h-64 rounded-xl bg-[#111114] border border-[#222229] animate-pulse" />;
  }

  if (!query.data) {
    return (
      <Card className="p-8 text-center">
        <p className="text-sm text-[#a1a1aa]">Device not found.</p>
        <Link to="/dashboard" className="mt-4 inline-block">
          <Button variant="secondary" size="sm">
            Back to Devices
          </Button>
        </Link>
      </Card>
    );
  }

  const device = query.data.device;
  const m = device.latestMetrics;
  const memPct = m && m.memoryTotalBytes > 0 ? (m.memoryUsedBytes / m.memoryTotalBytes) * 100 : 0;

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-violet-300/20 bg-gradient-to-br from-violet-950/70 to-zinc-950 p-6 space-y-6 break-all">
        <div className="space-y-1">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs text-[#a1a1aa] hover:text-[#f4f4f6]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All devices
          </Link>
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-semibold tracking-tight">{device.name}</h1>
            <Badge tone={device.status === "online" ? "online" : "neutral"}>
              {device.status === "online" ? "Online" : "Offline"}
            </Badge>
          </div>
          <p className="text-xs text-[#71717a] font-mono">
            {device.hostname} · ID {device.id}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            {
              path: "desktop",
              label: "Remote Desktop",
              Icon: Monitor,
              allowed: device.capabilities.remoteDesktop,
            },
            { path: "files", label: "Files", Icon: FolderOpen, allowed: device.capabilities.files },
            { path: "monitoring", label: "Monitoring", Icon: Activity, allowed: true },
          ].map(({ path, label, Icon, allowed }) => {
            const enabled =
              path === "monitoring" || (allowed && device.status === "online" && !query.isError);
            const cls = "inline-flex gap-2 items-center px-4 h-11 rounded-xl text-sm font-medium ";
            return enabled ? (
              <Link
                key={path}
                to={`/devices/${device.id}/${path}`}
                className={
                  cls +
                  (path === "desktop"
                    ? "bg-violet-600 hover:bg-violet-500"
                    : "bg-white/10 hover:bg-white/20")
                }
              >
                <Icon size={17} />
                {label}
              </Link>
            ) : (
              <button disabled key={path} className={cls + "text-zinc-400 bg-white/5"}>
                <Icon size={17} />
                {label} · {!allowed ? "Disabled on PC" : query.isError ? "Unavailable" : "Offline"}
              </button>
            );
          })}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setNewName(device.name);
              setRenameOpen(true);
            }}
          >
            <Pencil className="h-3.5 w-3.5" />
            Rename
          </Button>
          <Button variant="danger" size="sm" onClick={() => setUnpairOpen(true)}>
            <Trash2 className="h-3.5 w-3.5" />
            Unpair
          </Button>
        </div>
      </div>

      {query.isError && <p role="alert">Refresh failed. Showing the last known status.</p>}
      {m && (
        <section aria-label="Last reported metrics" className="grid sm:grid-cols-3 gap-3">
          {[
            ["CPU", formatPercent(m.cpuPercent)],
            ["Memory", formatPercent(memPct)],
            ["Uptime", formatDuration(m.uptimeSec)],
          ].map(([label, value]) => (
            <Card key={label} className="p-5">
              <div className="text-sm text-violet-300">{label}</div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">{value}</div>
              <div className="text-xs mt-2 text-zinc-400">
                Last heartbeat · {formatRelativeTime(device.lastSeenAt)}
              </div>
            </Card>
          ))}
        </section>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-5 lg:col-span-2 space-y-4">
          <h2 className="text-sm font-semibold">Hardware &amp; System</h2>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs">
            {[
              ["Operating System", `${device.osName} (${device.osVersion})`],
              ["Architecture", device.architecture],
              ["Processor", device.cpuModel],
              ["CPU Cores", `${device.cpuCores} physical / ${device.cpuLogicalProcessors} logical`],
              ["Installed RAM", formatBytes(device.memoryTotalBytes)],
              ["GPU", m?.extras?.gpuName ?? "—"],
              [
                "Temperature",
                m?.extras?.temperatureC != null ? `${m.extras.temperatureC.toFixed(1)} °C` : "—",
              ],
              [
                "Battery",
                m?.extras?.batteryPercent != null
                  ? `${m.extras.batteryPercent}%${m.extras.isCharging ? " (Charging)" : ""}`
                  : m?.extras?.powerSource === "ac"
                    ? "AC Power"
                    : "—",
              ],
              [
                "Processes / Local IP",
                `${m?.extras?.processCount ?? "—"} / ${m?.extras?.localIp ?? "—"}`,
              ],
              ["Agent Version", `v${device.agentVersion}`],
              ["Last Heartbeat", formatRelativeTime(device.lastSeenAt)],
              ["Uptime", m ? formatDuration(m.uptimeSec) : "—"],
            ].map(([label, val]) => (
              <div key={label} className="border-b border-[#1c1c23] pb-2.5">
                <dt className="text-[#71717a]">{label}</dt>
                <dd className="mt-0.5 text-[#f4f4f6] font-medium break-words">{val}</dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card className="p-5 space-y-4">
          <h2 className="text-sm font-semibold">Permissions &amp; Telemetry</h2>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between py-1.5 border-b border-[#1c1c23]">
              <span className="text-[#a1a1aa]">Remote Desktop</span>
              <Badge tone={device.capabilities.remoteDesktop ? "online" : "neutral"}>
                {device.capabilities.remoteDesktop ? "Enabled on PC" : "Disabled on PC"}
              </Badge>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-[#1c1c23]">
              <span className="text-[#a1a1aa]">File Access</span>
              <Badge tone={device.capabilities.files ? "online" : "neutral"}>
                {device.capabilities.files ? "Enabled on PC" : "Disabled on PC"}
              </Badge>
            </div>
          </div>

          {m ? (
            <div className="space-y-3 pt-2">
              <MetricBar
                label="CPU"
                valueText={formatPercent(m.cpuPercent)}
                percent={m.cpuPercent}
              />
              <MetricBar
                label="Memory"
                valueText={`${formatBytes(m.memoryUsedBytes)} / ${formatBytes(m.memoryTotalBytes)}`}
                percent={memPct}
              />
              {m.disks.map((d) => {
                const used = Math.max(0, d.totalBytes - d.freeBytes);
                const pct = d.totalBytes > 0 ? (used / d.totalBytes) * 100 : 0;
                return (
                  <MetricBar
                    key={d.name}
                    label={`Disk ${d.name}`}
                    valueText={`${formatBytes(d.freeBytes)} free / ${formatBytes(d.totalBytes)}`}
                    percent={pct}
                  />
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-[#71717a]">No telemetry received yet.</p>
          )}

          <Link to={`/history?device=${device.id}`} className="block pt-2">
            <Button variant="ghost" size="sm" className="w-full">
              <History className="h-3.5 w-3.5" />
              View connection history
            </Button>
          </Link>
        </Card>
      </div>

      <Modal open={renameOpen} onClose={() => setRenameOpen(false)} title="Rename Device">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            renameMutation.mutate();
          }}
          className="space-y-4"
        >
          <Input
            label="Display name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setRenameOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={renameMutation.isPending}>
              Save
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={unpairOpen}
        onClose={() => setUnpairOpen(false)}
        title="Unpair Device"
        description={`This immediately revokes ${device.name}'s credential and disconnects the Windows Agent.`}
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setUnpairOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => unpairMutation.mutate()}
            disabled={unpairMutation.isPending}
          >
            {unpairMutation.isPending ? "Unpairing…" : "Unpair Device"}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
