import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Device } from "@vanta/contracts";
import { backoffDelayMs, type DashboardEvent } from "@vanta/protocol";
import { computeDiskTotals } from "@vanta/shared";

export type LiveState = "connecting" | "connected" | "reconnecting" | "offline";

export function wsUrl(path: string): string {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}${path}`;
}

/**
 * Maintains a live WebSocket to /ws/dashboard with exponential backoff,
 * keeping device status, capabilities, and real-time metrics synchronized.
 */
export function useDashboardRealtime(enabled: boolean): LiveState {
  const qc = useQueryClient();
  const [state, setState] = useState<LiveState>(enabled ? "connecting" : "offline");

  useEffect(() => {
    if (!enabled) {
      setState("offline");
      return;
    }

    let closed = false;
    let attempt = 0;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;

    const connect = () => {
      if (closed) return;
      setState(attempt === 0 ? "connecting" : "reconnecting");
      ws = new WebSocket(wsUrl("/ws/dashboard"));

      ws.onopen = () => {
        attempt = 0;
        setState("connected");
        pingTimer = setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) ws.send("ping");
        }, 25_000);
      };

      ws.onmessage = (ev) => {
        if (typeof ev.data !== "string" || ev.data === "pong") return;
        let event: DashboardEvent;
        try {
          event = JSON.parse(ev.data) as DashboardEvent;
        } catch {
          return;
        }

        const updateDeviceList = (updater: (d: Device) => Device) => {
          qc.setQueryData<{ devices: Device[] }>(["devices"], (prev) =>
            prev ? { devices: prev.devices.map(updater) } : prev,
          );
        };

        switch (event.t) {
          case "device.status": {
            updateDeviceList((d) =>
              d.id === event.d.deviceId
                ? { ...d, status: event.d.status, lastSeenAt: event.d.lastSeenAt }
                : d,
            );
            qc.setQueryData<{ device: Device }>(["device", event.d.deviceId], (prev) =>
              prev
                ? {
                    device: {
                      ...prev.device,
                      status: event.d.status,
                      lastSeenAt: event.d.lastSeenAt,
                    },
                  }
                : prev,
            );
            break;
          }
          case "device.capabilities": {
            updateDeviceList((d) =>
              d.id === event.d.deviceId ? { ...d, capabilities: event.d.capabilities } : d,
            );
            qc.setQueryData<{ device: Device }>(["device", event.d.deviceId], (prev) =>
              prev ? { device: { ...prev.device, capabilities: event.d.capabilities } } : prev,
            );
            break;
          }
          case "device.metrics": {
            const m = event.d.metrics;
            const { usedBytes, totalBytes } = computeDiskTotals(m.disks);
            const point = {
              recordedAt: m.collectedAt,
              cpuPercent: m.cpuPercent,
              memoryUsedBytes: m.memoryUsedBytes,
              memoryTotalBytes: m.memoryTotalBytes,
              diskUsedBytes: usedBytes,
              diskTotalBytes: totalBytes,
              disks: m.disks,
              networkOnline: m.network.online,
              uptimeSec: m.uptimeSec,
              extras: m.extras ?? null,
            };
            updateDeviceList((d) =>
              d.id === event.d.deviceId
                ? { ...d, status: "online", lastSeenAt: m.collectedAt, latestMetrics: point }
                : d,
            );
            qc.setQueryData<{ device: Device }>(["device", event.d.deviceId], (prev) =>
              prev
                ? {
                    device: {
                      ...prev.device,
                      status: "online",
                      lastSeenAt: m.collectedAt,
                      latestMetrics: point,
                    },
                  }
                : prev,
            );
            break;
          }
          case "device.removed": {
            qc.setQueryData<{ devices: Device[] }>(["devices"], (prev) =>
              prev ? { devices: prev.devices.filter((d) => d.id !== event.d.deviceId) } : prev,
            );
            break;
          }
          case "session.state": {
            qc.invalidateQueries({ queryKey: ["session", event.d.sessionId] });
            break;
          }
          case "transfer.state": {
            qc.invalidateQueries({ queryKey: ["transfer", event.d.transferId] });
            break;
          }
        }
      };

      ws.onclose = () => {
        if (pingTimer) clearInterval(pingTimer);
        if (closed) return;
        const delay = backoffDelayMs(attempt++);
        setState("reconnecting");
        reconnectTimer = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();
    return () => {
      closed = true;
      if (pingTimer) clearInterval(pingTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [enabled, qc]);

  return state;
}
