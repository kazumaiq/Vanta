import React, { useEffect, useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Activity,
  Check,
  Copy,
  Download,
  FolderOpen,
  Laptop,
  Monitor,
  Plus,
  RefreshCw,
} from "lucide-react";
import type { Device } from "@vanta/contracts";
import { formatBytes, formatPercent, formatRelativeTime } from "@vanta/shared";
import { api } from "../lib/api.ts";
import { useT } from "../lib/i18n.ts";
import { useUiStore } from "../store/ui.ts";
import { Badge, Button, Card, EmptyState, MetricBar, Modal } from "../components/ui.tsx";

function DeviceCard({ device }: { device: Device }) {
  const { t } = useT();
  const m = device.latestMetrics;
  const memPct = m && m.memoryTotalBytes > 0 ? (m.memoryUsedBytes / m.memoryTotalBytes) * 100 : 0;
  const diskPct = m && m.diskTotalBytes > 0 ? (m.diskUsedBytes / m.diskTotalBytes) * 100 : 0;

  return (
    <Card className="p-5 flex flex-col justify-between gap-5 hover:border-violet-500/35 transition-colors">
      <div>
        <div className="flex items-start justify-between gap-3">
          <Link to={`/devices/${device.id}`} className="min-w-0 group">
            <h2 className="text-sm font-semibold text-[#f4f4f6] group-hover:text-violet-300 transition-colors truncate">
              {device.name}
            </h2>
            <p className="mt-0.5 text-xs text-[#8b8b96] truncate">
              {device.osName} · v{device.agentVersion}
            </p>
          </Link>
          <Badge tone={device.status === "online" ? "online" : "neutral"}>
            {device.status === "online" ? t.dashboard.online : t.dashboard.offline}
          </Badge>
        </div>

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
            <p className="text-xs text-[#8b8b96] py-4">{t.dashboard.waitingHeartbeat}</p>
          )}
        </div>
      </div>

      <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
        <span className="text-[11px] text-[#8b8b96]">
          {t.dashboard.seen} {formatRelativeTime(device.lastSeenAt)}
        </span>
        <div className="flex items-center gap-1.5">
          <Link to={`/devices/${device.id}/desktop`}>
            <Button variant="secondary" size="sm" title={t.dashboard.desktop}>
              <Monitor className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.dashboard.desktop}</span>
            </Button>
          </Link>
          <Link to={`/devices/${device.id}/files`}>
            <Button variant="ghost" size="sm" title="Files">
              <FolderOpen className="h-3.5 w-3.5" />
            </Button>
          </Link>
          <Link to={`/devices/${device.id}/monitoring`}>
            <Button variant="ghost" size="sm" title="Monitoring">
              <Activity className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </div>
    </Card>
  );
}

export default function DashboardPage() {
  const { t } = useT();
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
  const onlineCount = devices.filter((d) => d.status === "online").length;

  const copyCode = async () => {
    if (!pairMutation.data) return;
    await navigator.clipboard.writeText(pairMutation.data.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t.dashboard.title}</h1>
          <p className="mt-1 text-xs text-[#a1a1aa]">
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

      {devicesQuery.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-56 rounded-xl bg-[#0f0f13] border border-white/[0.06] animate-pulse"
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
            <div className="h-20 rounded-xl bg-[#0d0d10] border border-[#24242c] flex items-center justify-center text-xs text-[#a1a1aa]">
              {t.dashboard.generatingCode}
            </div>
          ) : pairMutation.data ? (
            <>
              <div className="rounded-xl bg-[#0d0d10] border border-[#282834] p-5 text-center">
                <p
                  data-testid="pairing-code"
                  className="font-mono text-2xl sm:text-3xl font-semibold tracking-[0.2em] text-violet-300"
                >
                  {pairMutation.data.code}
                </p>
                <p className="mt-2 text-[11px] text-[#8b8b96]">
                  {t.dashboard.serverUrl}:{" "}
                  <span className="font-mono text-[#a1a1aa]">{window.location.origin}</span>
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
              <div className="pt-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2 text-xs text-[#a1a1aa]">
                <span>Windows 10 / 11 (x64):</span>
                <div className="flex items-center gap-2">
                  <a
                    href="https://github.com/kazumaiq/Vanta/releases/download/v1.0.0/VANTA-Setup-1.0.0-x64.msi"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-violet-300 hover:text-violet-200 font-medium"
                  >
                    <Download className="h-3.5 w-3.5" />
                    MSI
                  </a>
                  <span>·</span>
                  <a
                    href="https://github.com/kazumaiq/Vanta/releases/download/v1.0.0/VANTA.exe"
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
