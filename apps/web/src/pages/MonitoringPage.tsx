import React, { useState } from "react";
import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Wifi, WifiOff } from "lucide-react";
import type { MetricsRange } from "@vanta/contracts";
import { formatBytes, formatDuration, formatPercent } from "@vanta/shared";
import { api } from "../lib/api.ts";
import { Badge, Card, MetricBar, SparklineChart } from "../components/ui.tsx";

const RANGES: MetricsRange[] = ["1h", "6h", "24h", "7d"];

export default function MonitoringPage() {
  const { id = "" } = useParams();
  const [range, setRange] = useState<MetricsRange>("1h");

  const deviceQuery = useQuery({
    queryKey: ["device", id],
    queryFn: () => api.getDevice(id),
    enabled: Boolean(id),
  });

  const metricsQuery = useQuery({
    queryKey: ["metrics", id, range],
    queryFn: () => api.getDeviceMetrics(id, range),
    enabled: Boolean(id),
    refetchInterval: 30_000,
  });

  const device = deviceQuery.data?.device;
  const points = metricsQuery.data?.points ?? [];
  const latest = points[points.length - 1] ?? device?.latestMetrics ?? null;

  const cpuSeries = points.map((p) => p.cpuPercent);
  const ramSeries = points.map((p) =>
    p.memoryTotalBytes > 0 ? (p.memoryUsedBytes / p.memoryTotalBytes) * 100 : 0,
  );
  const diskSeries = points.map((p) =>
    p.diskTotalBytes > 0 ? (p.diskUsedBytes / p.diskTotalBytes) * 100 : 0,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Link
            to={`/devices/${id}`}
            className="inline-flex items-center gap-1.5 text-xs text-[#a1a1aa] hover:text-[#f4f4f6]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {device?.name ?? "Device"}
          </Link>
          <h1 className="mt-0.5 text-xl font-semibold tracking-tight">System Monitoring</h1>
        </div>

        <div className="inline-flex rounded-lg border border-[#24242d] bg-[#111114] p-0.5">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                range === r ? "bg-violet-600 text-white" : "text-[#a1a1aa] hover:text-[#f4f4f6]"
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4">
          <p className="text-xs text-[#8b8b96]">CPU / Температура</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold">
            {latest ? formatPercent(latest.cpuPercent) : "—"}
          </p>
          <p className="text-[11px] text-[#a78bfa] font-mono mt-0.5">
            {latest?.extras?.temperatureC != null
              ? `${latest.extras.temperatureC.toFixed(1)} °C`
              : "Сенсор °C недоступен"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#8b8b96]">Память RAM</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold">
            {latest ? formatBytes(latest.memoryUsedBytes) : "—"}
          </p>
          <p className="text-[11px] text-[#8b8b96]">
            из {latest ? formatBytes(latest.memoryTotalBytes) : "—"}
            {latest?.extras?.processCount != null ? ` · ${latest.extras.processCount} проц.` : ""}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#8b8b96]">Питание / Батарея</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold">
            {latest?.extras?.batteryPercent != null
              ? `${latest.extras.batteryPercent}%`
              : latest?.extras?.powerSource === "ac"
                ? "От сети"
                : "—"}
          </p>
          <p className="text-[11px] text-[#8b8b96]">
            {latest?.extras?.isCharging
              ? "Заряжается (от сети)"
              : latest?.extras?.powerSource === "battery"
                ? "От батареи"
                : `Аптайм ${latest ? formatDuration(latest.uptimeSec) : "—"}`}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#8b8b96]">Сеть, GPU и агент</p>
          <div className="mt-1.5 flex items-center gap-2">
            {latest?.networkOnline ? (
              <Badge tone="online">
                <Wifi className="h-3 w-3" />
                Онлайн
              </Badge>
            ) : (
              <Badge tone="neutral">
                <WifiOff className="h-3 w-3" />
                Офлайн
              </Badge>
            )}
            {latest?.extras?.localIp && (
              <span className="font-mono text-[11px] text-[#a1a1aa]">{latest.extras.localIp}</span>
            )}
          </div>
          <p
            className="mt-1.5 text-[11px] text-[#8b8b96] truncate"
            title={latest?.extras?.gpuName ?? ""}
          >
            {latest?.extras?.gpuName ?? `Агент v${device?.agentVersion ?? "—"}`}
          </p>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">CPU Usage (%)</h2>
            <span className="font-mono text-xs text-[#a1a1aa]">{points.length} samples</span>
          </div>
          <SparklineChart values={cpuSeries} max={100} label="CPU usage chart" stroke="#8b5cf6" />
        </Card>

        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Memory Usage (%)</h2>
            <span className="font-mono text-xs text-[#a1a1aa]">
              {latest && latest.memoryTotalBytes > 0
                ? formatPercent((latest.memoryUsedBytes / latest.memoryTotalBytes) * 100)
                : "—"}
            </span>
          </div>
          <SparklineChart
            values={ramSeries}
            max={100}
            label="Memory usage chart"
            stroke="#38bdf8"
          />
        </Card>
      </div>

      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Storage Volumes</h2>
          <span className="font-mono text-xs text-[#a1a1aa]">
            {latest
              ? `${formatBytes(latest.diskTotalBytes - latest.diskUsedBytes)} free of ${formatBytes(latest.diskTotalBytes)}`
              : "—"}
          </span>
        </div>
        {diskSeries.length > 1 && (
          <SparklineChart
            values={diskSeries}
            max={100}
            height={96}
            label="Disk usage chart"
            stroke="#22c55e"
          />
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          {(latest?.disks ?? device?.disks ?? []).map((d) => {
            const used = Math.max(0, d.totalBytes - d.freeBytes);
            const pct = d.totalBytes > 0 ? (used / d.totalBytes) * 100 : 0;
            return (
              <MetricBar
                key={d.name}
                label={`${d.name}${d.label ? ` (${d.label})` : ""}`}
                valueText={`${formatBytes(d.freeBytes)} free / ${formatBytes(d.totalBytes)}`}
                percent={pct}
              />
            );
          })}
        </div>
      </Card>
    </div>
  );
}
