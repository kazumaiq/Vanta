import React, { useEffect, useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Activity,
  BatteryCharging,
  Check,
  Copy,
  Cpu,
  Download,
  FolderOpen,
  Laptop,
  Monitor,
  Plus,
  RefreshCw,
  Thermometer,
  Wifi,
} from "lucide-react";
import type { Device } from "@vanta/contracts";
import { formatBytes, formatPercent, formatRelativeTime } from "@vanta/shared";
import { api } from "../lib/api.ts";
import { useT } from "../lib/i18n.ts";
import { useUiStore } from "../store/ui.ts";
import { Badge, Button, EmptyState, MetricBar, Modal } from "../components/ui.tsx";

const MSI_DOWNLOAD_URL =
  "https://github.com/kazumaiq/Vanta/releases/download/v1.0.0/VANTA-Setup-1.0.0-x64.msi";
const EXE_DOWNLOAD_URL =
  "https://github.com/kazumaiq/Vanta/releases/download/v1.0.0/VANTA.exe";

function DeviceCard({ device }: { device: Device }) {
  const { t, locale } = useT();
  const isRu = locale === "ru";
  const m = device.latestMetrics;
  const memPct = m && m.memoryTotalBytes > 0 ? (m.memoryUsedBytes / m.memoryTotalBytes) * 100 : 0;
  const diskPct = m && m.diskTotalBytes > 0 ? (m.diskUsedBytes / m.diskTotalBytes) * 100 : 0;
  const isOnline = device.status === "online";

  return (
    <div className="rounded-2xl vanta-surface-interactive p-5 flex flex-col justify-between gap-5">
      <div>
        {/* Card header */}
        <div className="flex items-start justify-between gap-3">
          <Link to={`/devices/${device.id}`} className="flex items-start gap-3 min-w-0 group">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                isOnline
                  ? "bg-violet-500/12 border-violet-400/25 text-violet-300"
                  : "bg-white/[0.04] border-white/[0.08] text-[#7e7e8a]"
              }`}
            >
              <Monitor className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#f5f5f7] group-hover:text-violet-300 transition-colors truncate">
                {device.name}
              </h2>
              <p className="mt-0.5 text-[11px] text-[#7e7e8a] truncate">
                {device.osName} · v{device.agentVersion}
              </p>
            </div>
          </Link>
          <Badge tone={isOnline ? "online" : "neutral"}>
            {isOnline ? t.dashboard.online : t.dashboard.offline}
          </Badge>
        </div>

        {/* Live hardware pills */}
        {m && (m.extras?.temperatureC != null || m.extras?.batteryPercent != null || m.extras?.localIp) && (
          <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
            {m.extras?.temperatureC != null && (
              <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.06] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] text-[#c4c4d0]">
                <Thermometer className="h-3 w-3 text-amber-300" />
                {Math.round(m.extras.temperatureC)}°C
              </span>
            )}
            {m.extras?.batteryPercent != null && (
              <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.06] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] text-[#c4c4d0]">
                <BatteryCharging className="h-3 w-3 text-emerald-300" />
                {Math.round(m.extras.batteryPercent)}%
              </span>
            )}
            {m.extras?.localIp && (
              <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.06] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] text-[#9a9aa6]">
                <Wifi className="h-3 w-3 text-violet-300" />
                {m.extras.localIp}
              </span>
            )}
          </div>
        )}

        {/* Metrics */}
        <div className="mt-4 space-y-2.5">
          {m ? (
            <>
              <MetricBar
                label={t.dashboard.cpu}
                valueText={formatPercent(m.cpuPercent)}
                percent={m.cpuPercent}
              />
              <MetricBar
                label={t.dashboard.memory}
                valueText={`${formatBytes(m.memoryUsedBytes)} / ${formatBytes(m.memoryTotalBytes)}`}
                percent={memPct}
              />
              <MetricBar
                label={t.dashboard.storage}
                valueText={`${formatBytes(m.diskUsedBytes)} / ${formatBytes(m.diskTotalBytes)}`}
                percent={diskPct}
              />
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-white/[0.07] bg-white/[0.015] px-3 py-5 text-center">
              <p className="text-xs text-[#7e7e8a]">{t.dashboard.waitingHeartbeat}</p>
            </div>
          )}
        </div>
      </div>

      {/* Footer actions */}
      <div className="pt-3.5 border-t border-white/[0.06] flex items-center justify-between gap-2">
        <span className="text-[11px] text-[#7e7e8a] truncate">
          {t.dashboard.seen} {formatRelativeTime(device.lastSeenAt)}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <Link to={`/devices/${device.id}/desktop`}>
            <Button
              variant={isOnline ? "primary" : "secondary"}
              size="sm"
              title={t.dashboard.desktop}
              className="h-8 px-2.5"
            >
              <Monitor className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.dashboard.desktop}</span>
            </Button>
          </Link>
          <Link to={`/devices/${device.id}/files`}>
            <Button variant="secondary" size="sm" title={isRu ? "Файлы" : "Files"} className="h-8 px-2.5">
              <FolderOpen className="h-3.5 w-3.5" />
            </Button>
          </Link>
          <Link to={`/devices/${device.id}/monitoring`}>
            <Button
              variant="secondary"
              size="sm"
              title={isRu ? "Мониторинг" : "Monitoring"}
              className="h-8 px-2.5"
            >
              <Activity className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { t, locale } = useT();
  const isRu = locale === "ru";
  const { pairModalOpen, setPairModalOpen, pushToast } = useUiStore();
  const [copied, setCopied] = useState(false);

  const devicesQuery = useQuery({
    queryKey: ["devices"],
    queryFn: api.listDevices,
    refetchInterval: 30_000,
  });

  const pairMutation = useMutation({
    mutationFn: api.createPairingCode,
    onError: (err) => {
      pushToast({
        title: "Error",
        description: err instanceof Error ? err.message : undefined,
        tone: "danger",
      });
    },
  });

  useEffect(() => {
    if (pairModalOpen && !pairMutation.data && !pairMutation.isPending) {
      pairMutation.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pairModalOpen]);

  const devices = devicesQuery.data?.devices ?? [];
  const onlineDevices = devices.filter((d) => d.status === "online");
  const onlineCount = onlineDevices.length;
  const desktopReadyCount = devices.filter((d) => d.capabilities.remoteDesktop).length;
  const avgCpu =
    onlineDevices.length > 0
      ? onlineDevices.reduce((acc, d) => acc + (d.latestMetrics?.cpuPercent ?? 0), 0) /
        onlineDevices.length
      : null;

  const copyCode = async () => {
    if (!pairMutation.data) return;
    await navigator.clipboard.writeText(pairMutation.data.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-violet-400 mb-1">
            {isRu ? "ЦЕНТР УПРАВЛЕНИЯ" : "COMMAND CENTER"}
          </p>
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[#fafafa]">
            {t.dashboard.title}
          </h1>
          <p className="mt-1 text-xs text-[#9a9aa6]">
            {devices.length === 0
              ? t.dashboard.emptyHint
              : t.dashboard.onlineSummary(onlineCount, devices.length)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => devicesQuery.refetch()}
            disabled={devicesQuery.isFetching}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${devicesQuery.isFetching ? "animate-spin" : ""}`} />
            {t.dashboard.refresh}
          </Button>
          <Button variant="primary" size="sm" onClick={() => setPairModalOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            {t.dashboard.pairDevice}
          </Button>
        </div>
      </div>

      {/* Summary KPI Strip */}
      {devices.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl vanta-surface px-4 py-3.5">
            <p className="text-[11px] text-[#7e7e8a]">{isRu ? "Всего устройств" : "Total PCs"}</p>
            <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-[#f5f5f7]">
              {devices.length}
            </p>
          </div>
          <div className="rounded-2xl vanta-surface px-4 py-3.5">
            <p className="text-[11px] text-[#7e7e8a]">{isRu ? "Сейчас в сети" : "Online Now"}</p>
            <div className="mt-1 flex items-center gap-2">
              <span className="font-mono tabular-nums text-xl font-semibold text-emerald-300">
                {onlineCount}
              </span>
              {onlineCount > 0 && (
                <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
              )}
            </div>
          </div>
          <div className="rounded-2xl vanta-surface px-4 py-3.5">
            <p className="text-[11px] text-[#7e7e8a]">
              {isRu ? "Экран разрешён" : "Desktop Ready"}
            </p>
            <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-violet-300">
              {desktopReadyCount}
            </p>
          </div>
          <div className="rounded-2xl vanta-surface px-4 py-3.5">
            <p className="text-[11px] text-[#7e7e8a]">
              {isRu ? "Средний CPU онлайн" : "Avg Online CPU"}
            </p>
            <div className="mt-1 flex items-center gap-1.5">
              <Cpu className="h-4 w-4 text-violet-400" />
              <span className="font-mono tabular-nums text-xl font-semibold text-[#f5f5f7]">
                {avgCpu !== null ? formatPercent(avgCpu) : "—"}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Device Grid */}
      {devicesQuery.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-60 rounded-2xl vanta-surface animate-pulse"
            />
          ))}
        </div>
      ) : devices.length === 0 ? (
        <EmptyState
          icon={<Laptop className="h-5 w-5" />}
          title={t.dashboard.emptyTitle}
          description={t.dashboard.emptyDesc}
          action={
            <Button variant="primary" onClick={() => setPairModalOpen(true)}>
              <Plus className="h-4 w-4" />
              {t.dashboard.generateCode}
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {devices.map((device) => (
            <DeviceCard key={device.id} device={device} />
          ))}
        </div>
      )}

      {/* Pairing Modal */}
      <Modal
        open={pairModalOpen}
        onClose={() => {
          setPairModalOpen(false);
          pairMutation.reset();
        }}
        title={t.dashboard.pairModalTitle}
        description={t.dashboard.pairModalDesc}
      >
        <div className="space-y-4">
          {pairMutation.isPending ? (
            <div className="h-24 rounded-xl bg-[#09090d] border border-white/[0.08] flex items-center justify-center text-xs text-[#9a9aa6]">
              {t.dashboard.generatingCode}
            </div>
          ) : pairMutation.data ? (
            <>
              <div className="rounded-xl bg-[#09090d] border border-violet-500/25 p-5 text-center shadow-[inset_0_1px_0_0_rgba(139,92,246,0.12)]">
                <p
                  data-testid="pairing-code"
                  className="font-mono text-2xl sm:text-3xl font-semibold tracking-[0.22em] text-violet-300"
                >
                  {pairMutation.data.code}
                </p>
                <p className="mt-2.5 text-[11px] text-[#7e7e8a]">
                  {t.dashboard.serverUrl}:{" "}
                  <span className="font-mono text-[#c4c4d0]">{window.location.origin}</span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="primary" className="flex-1" onClick={copyCode}>
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? t.dashboard.copied : t.dashboard.copyCode}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => pairMutation.mutate()}
                  disabled={pairMutation.isPending}
                >
                  {t.dashboard.newCode}
                </Button>
              </div>
              <div className="pt-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2 text-xs text-[#9a9aa6]">
                <span>Windows 10 / 11 (x64):</span>
                <div className="flex items-center gap-2">
                  <a
                    href={MSI_DOWNLOAD_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-violet-300 hover:text-violet-200 font-medium"
                  >
                    <Download className="h-3.5 w-3.5" />
                    MSI
                  </a>
                  <span>·</span>
                  <a
                    href={EXE_DOWNLOAD_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-violet-300 hover:text-violet-200 font-medium"
                  >
                    <Download className="h-3.5 w-3.5" />
                    VANTA.exe
                  </a>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}
