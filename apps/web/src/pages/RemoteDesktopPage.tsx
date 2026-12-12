import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Hand,
  Keyboard,
  Maximize2,
  Minimize2,
  MousePointer2,
  MousePointerClick,
  PhoneOff,
  Play,
  ShieldAlert,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { InputMessage, SignalingServerMessage } from "@vanta/protocol";
import { ApiError, api } from "../lib/api.ts";
import { useT } from "../lib/i18n.ts";
import { wsUrl } from "../lib/realtime.ts";
import { useUiStore } from "../store/ui.ts";
import { Badge, Button, Card } from "../components/ui.tsx";

interface RtcTelemetry {
  rttMs: number | null;
  iceSetupMs: number | null;
  fps: number | null;
  packetLossPct: number | null;
  jitterMs: number | null;
  resolution: string | null;
  mode: "direct" | "relay" | "unknown";
}

type Stage =
  "idle" | "requesting" | "waiting_consent" | "connecting" | "connected" | "ended" | "error";

export default function RemoteDesktopPage() {
  const { id = "" } = useParams();
  const { locale } = useT();
  const ru = locale === "ru";
  const { pushToast } = useUiStore();

  const deviceQuery = useQuery({
    queryKey: ["device", id],
    queryFn: () => api.getDevice(id),
    enabled: Boolean(id),
  });

  const [stage, setStage] = useState<Stage>("idle");
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [quality, setQuality] = useState<"auto" | "high" | "balanced" | "low">("high");
  const [showStats, setShowStats] = useState(false);
  const [immersive, setImmersive] = useState(false);
  const [touchMode, setTouchMode] = useState<"trackpad" | "direct">("trackpad");
  const [rightClickMode, setRightClickMode] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [mobileText, setMobileText] = useState("");
  const [showMobileKeyboard, setShowMobileKeyboard] = useState(false);
  const [cursorPos, setCursorPos] = useState({ x: 0.5, y: 0.5 });
  const [stats, setStats] = useState<RtcTelemetry>({
    rttMs: null,
    iceSetupMs: null,
    fps: null,
    packetLossPct: null,
    jitterMs: null,
    resolution: null,
    mode: "unknown",
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const iceStartRef = useRef<number>(0);

  // Trackpad state refs for zero-lag touch gestures
  const cursorRef = useRef({ x: 0.5, y: 0.5 });
  const touchStartRef = useRef<{ x: number; y: number; t: number; moved: boolean } | null>(null);

  const sendInput = useCallback((msg: InputMessage) => {
    const dc = dcRef.current;
    if (dc && dc.readyState === "open") {
      dc.send(JSON.stringify(msg));
    }
  }, []);

  const sendKeyTap = useCallback(
    (code: string, key = code) => {
      sendInput({ t: "kd", code, key });
      setTimeout(() => sendInput({ t: "ku", code, key }), 35);
    },
    [sendInput],
  );

  const sendKeyCombo = useCallback(
    (modCode: string, keyCode: string) => {
      sendInput({ t: "kd", code: modCode, key: modCode });
      sendInput({ t: "kd", code: keyCode, key: keyCode });
      setTimeout(() => {
        sendInput({ t: "ku", code: keyCode, key: keyCode });
        sendInput({ t: "ku", code: modCode, key: modCode });
      }, 45);
    },
    [sendInput],
  );

  const cleanup = useCallback(async (notifyServer = true) => {
    const sid = sessionIdRef.current;
    sessionIdRef.current = null;
    dcRef.current?.close();
    dcRef.current = null;
    pcRef.current?.close();
    pcRef.current = null;
    wsRef.current?.close();
    wsRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    if (notifyServer && sid) {
      await api.endSession(sid).catch(() => {});
    }
  }, []);

  useEffect(() => {
    return () => {
      void cleanup(true);
    };
  }, [cleanup]);

  // Toggle true fullscreen (CSS viewport immersive + native Fullscreen API when supported)
  const toggleFullscreen = async () => {
    const next = !immersive;
    setImmersive(next);
    try {
      if (next && containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      } else if (!next && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // iOS Safari uses CSS fixed inset-0 immersive mode automatically.
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement && immersive) {
        // Keep CSS immersive if user didn't explicitly exit, or sync on desktop Esc.
      }
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, [immersive]);

  // Poll real WebRTC stats every second while connected
  useEffect(() => {
    if (stage !== "connected") return;
    let prevPacketsLost = 0;
    let prevPacketsRecv = 0;

    const timer = setInterval(async () => {
      const pc = pcRef.current;
      if (!pc) return;
      const report = await pc.getStats();
      let rttMs: number | null = null;
      let fps: number | null = null;
      let jitterMs: number | null = null;
      let lossPct: number | null = null;
      let resolution: string | null = null;
      let mode: RtcTelemetry["mode"] = "unknown";

      const localCandidates = new Map<string, { candidateType?: string }>();
      report.forEach((s) => {
        if (s.type === "local-candidate") {
          localCandidates.set(s.id, s as { candidateType?: string });
        }
      });

      report.forEach((s) => {
        if (s.type === "candidate-pair" && s.state === "succeeded" && s.nominated) {
          if (typeof s.currentRoundTripTime === "number") {
            rttMs = Math.round(s.currentRoundTripTime * 1000);
          }
          const lc = localCandidates.get(s.localCandidateId);
          if (lc?.candidateType === "relay") mode = "relay";
          else if (lc?.candidateType) mode = "direct";
        }
        if (s.type === "inbound-rtp" && s.kind === "video") {
          if (typeof s.framesPerSecond === "number") fps = Math.round(s.framesPerSecond);
          if (typeof s.jitter === "number") jitterMs = Number((s.jitter * 1000).toFixed(1));
          if (typeof s.frameWidth === "number" && typeof s.frameHeight === "number") {
            resolution = `${s.frameWidth}x${s.frameHeight}`;
          }
          const lost = Number(s.packetsLost ?? 0);
          const recv = Number(s.packetsReceived ?? 0);
          const dLost = Math.max(0, lost - prevPacketsLost);
          const dRecv = Math.max(0, recv - prevPacketsRecv);
          if (dLost + dRecv > 0) {
            lossPct = Number(((dLost / (dLost + dRecv)) * 100).toFixed(2));
          }
          prevPacketsLost = lost;
          prevPacketsRecv = recv;
        }
      });

      setStats((prev) => ({
        ...prev,
        rttMs,
        fps,
        jitterMs,
        packetLossPct: lossPct,
        resolution,
        mode,
      }));
    }, 1000);

    return () => clearInterval(timer);
  }, [stage]);

  const startSession = async () => {
    await cleanup(true);
    setStage("requesting");
    setStatusMessage(ru ? "Запрос сессии удалённого экрана…" : "Requesting remote desktop…");

    try {
      const { session, iceServers } = await api.createSession(id, "desktop");
      sessionIdRef.current = session.id;
      setStage("waiting_consent");
      setStatusMessage(
        ru
          ? "Ожидание подтверждения на ПК (или автоматический вход в доверенном режиме)…"
          : "Waiting for approval on Windows PC…",
      );

      const ws = new WebSocket(wsUrl(`/ws/signaling?sessionId=${session.id}`));
      wsRef.current = ws;

      const startPeer = async () => {
        setStage("connecting");
        setStatusMessage(ru ? "Установка WebRTC соединения…" : "Negotiating WebRTC…");
        iceStartRef.current = performance.now();

        const pc = new RTCPeerConnection({ iceServers: iceServers as RTCIceServer[] });
        pcRef.current = pc;
        pc.addTransceiver("video", { direction: "recvonly" });

        const dc = pc.createDataChannel("input", { ordered: true });
        dcRef.current = dc;
        dc.onopen = () => {
          sendInput({ t: "q", preset: quality });
        };

        pc.ontrack = (ev) => {
          if (videoRef.current && ev.streams[0]) {
            videoRef.current.srcObject = ev.streams[0];
            void videoRef.current.play().catch(() => {});
          }
        };

        pc.onicecandidate = (ev) => {
          if (ws.readyState !== WebSocket.OPEN) return;
          ws.send(
            JSON.stringify({
              t: "rtc.ice",
              d: {
                sessionId: session.id,
                candidate: ev.candidate ? ev.candidate.candidate : null,
                sdpMid: ev.candidate?.sdpMid ?? null,
                sdpMLineIndex: ev.candidate?.sdpMLineIndex ?? null,
              },
            }),
          );
        };

        pc.oniceconnectionstatechange = () => {
          if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
            const elapsed = Math.round(performance.now() - iceStartRef.current);
            setStats((prev) => ({ ...prev, iceSetupMs: prev.iceSetupMs ?? elapsed }));
            setStage("connected");
            setStatusMessage(ru ? "Подключено" : "Connected");
          } else if (
            pc.iceConnectionState === "failed" ||
            pc.iceConnectionState === "disconnected"
          ) {
            setStatusMessage(ru ? "Восстановление соединения…" : "Recovering connection…");
            pc.restartIce();
          }
        };

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        ws.send(JSON.stringify({ t: "rtc.offer", d: { sessionId: session.id, sdp: offer.sdp } }));
      };

      ws.onmessage = async (ev) => {
        if (typeof ev.data !== "string") return;
        const msg = JSON.parse(ev.data) as SignalingServerMessage;
        switch (msg.t) {
          case "session.state":
            if (msg.d.status === "active" && !pcRef.current) {
              await startPeer();
            } else if (msg.d.status === "denied") {
              setStage("ended");
              setStatusMessage(ru ? "Сессия отклонена на ПК" : "Session denied on device");
              await cleanup(false);
            } else if (msg.d.status === "ended" || msg.d.status === "expired") {
              setStage("ended");
              setStatusMessage(ru ? "Сессия завершена" : "Session ended");
              await cleanup(false);
            }
            break;
          case "rtc.answer":
            if (pcRef.current) {
              await pcRef.current.setRemoteDescription({ type: "answer", sdp: msg.d.sdp });
            }
            break;
          case "rtc.ice":
            if (pcRef.current && msg.d.candidate) {
              await pcRef.current.addIceCandidate({
                candidate: msg.d.candidate,
                sdpMid: msg.d.sdpMid ?? undefined,
                sdpMLineIndex: msg.d.sdpMLineIndex ?? undefined,
              });
            }
            break;
          case "error":
            setStage("error");
            setStatusMessage(msg.d.message);
            break;
        }
      };
    } catch (err) {
      setStage("error");
      const msg = err instanceof ApiError ? err.message : "Failed to start remote desktop";
      setStatusMessage(msg);
      pushToast({
        title: ru ? "Удалённый экран недоступен" : "Remote Desktop unavailable",
        description: msg,
        tone: "danger",
      });
    }
  };

  const normCoords = (e: React.PointerEvent<HTMLVideoElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLVideoElement>) => {
    if (stage !== "connected") return;
    if (e.pointerType === "touch" && touchMode === "trackpad") {
      touchStartRef.current = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
      return;
    }
    const { x, y } = normCoords(e);
    cursorRef.current = { x, y };
    setCursorPos({ x, y });
    const btn = (rightClickMode ? 2 : e.button === 2 ? 2 : e.button === 1 ? 1 : 0) as 0 | 1 | 2;
    sendInput({ t: "md", b: btn, x, y });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLVideoElement>) => {
    if (stage !== "connected") return;
    if (e.pointerType === "touch" && touchMode === "trackpad") {
      const prev = touchStartRef.current;
      if (!prev) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      if (Math.hypot(dx, dy) > 3) prev.moved = true;
      prev.x = e.clientX;
      prev.y = e.clientY;

      const rect = e.currentTarget.getBoundingClientRect();
      const sens = 1.45;
      const nx = Math.max(
        0,
        Math.min(1, cursorRef.current.x + (dx * sens) / Math.max(200, rect.width)),
      );
      const ny = Math.max(
        0,
        Math.min(1, cursorRef.current.y + (dy * sens) / Math.max(200, rect.height)),
      );
      cursorRef.current = { x: nx, y: ny };
      setCursorPos({ x: nx, y: ny });
      sendInput({ t: "mm", x: nx, y: ny });
      return;
    }
    const { x, y } = normCoords(e);
    cursorRef.current = { x, y };
    sendInput({ t: "mm", x, y });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLVideoElement>) => {
    if (stage !== "connected") return;
    if (e.pointerType === "touch" && touchMode === "trackpad") {
      const start = touchStartRef.current;
      touchStartRef.current = null;
      if (start && !start.moved && performance.now() - start.t < 320) {
        const { x, y } = cursorRef.current;
        const btn = (rightClickMode ? 2 : 0) as 0 | 1 | 2;
        sendInput({ t: "md", b: btn, x, y });
        setTimeout(() => sendInput({ t: "mu", b: btn, x, y }), 30);
      }
      return;
    }
    const { x, y } = normCoords(e);
    const btn = (rightClickMode ? 2 : e.button === 2 ? 2 : e.button === 1 ? 1 : 0) as 0 | 1 | 2;
    sendInput({ t: "mu", b: btn, x, y });
  };

  const handleWheel = (e: React.WheelEvent<HTMLVideoElement>) => {
    if (stage !== "connected") return;
    sendInput({ t: "wh", dx: Math.round(e.deltaX), dy: Math.round(e.deltaY) });
  };

  useEffect(() => {
    if (stage !== "connected") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      e.preventDefault();
      sendInput({ t: "kd", code: e.code, key: e.key });
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      e.preventDefault();
      sendInput({ t: "ku", code: e.code, key: e.key });
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [stage, sendInput]);

  const device = deviceQuery.data?.device;

  const viewportContent = (
    <div
      ref={containerRef}
      className={
        immersive
          ? "fixed inset-0 z-50 bg-black flex flex-col safe-top safe-bottom"
          : "overflow-hidden rounded-xl border border-[#222229] bg-[#060608]"
      }
    >
      {/* Top bar inside fullscreen */}
      {immersive && (
        <div className="h-12 px-3 bg-[#0c0c12]/95 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" />
            <span className="text-xs font-semibold truncate">{device?.name ?? "VANTA"}</span>
            {stats.rttMs != null && (
              <span className="font-mono text-[11px] text-[#a1a1aa]">{stats.rttMs}ms</span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setZoom((z) => (z <= 1 ? 1 : Number((z - 0.5).toFixed(1))))}
              aria-label="Zoom out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </Button>
            <span className="font-mono text-[11px] text-[#a1a1aa] w-8 text-center">{zoom}x</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setZoom((z) => (z >= 2.5 ? 2.5 : Number((z + 0.5).toFixed(1))))}
              aria-label="Zoom in"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </Button>
            <Button variant="secondary" size="sm" onClick={toggleFullscreen}>
              <Minimize2 className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={async () => {
                setImmersive(false);
                await cleanup(true);
                setStage("ended");
                setStatusMessage(ru ? "Сессия завершена" : "Session ended");
              }}
            >
              <PhoneOff className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* Video canvas */}
      <div
        className={`relative bg-[#050507] w-full flex items-center justify-center select-none touch-none overflow-auto ${
          immersive ? "flex-1 min-h-0" : "aspect-video"
        }`}
      >
        <div
          className="relative w-full h-full flex items-center justify-center"
          style={{
            transform: zoom > 1 ? `scale(${zoom})` : undefined,
            transformOrigin: `${cursorPos.x * 100}% ${cursorPos.y * 100}%`,
          }}
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            onContextMenu={(e) => e.preventDefault()}
            onPointerMove={handlePointerMove}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            onWheel={handleWheel}
            className={`w-full h-full object-contain ${stage === "connected" ? "block" : "hidden"}`}
          />

          {/* Trackpad virtual cursor indicator for mobile */}
          {stage === "connected" && touchMode === "trackpad" && (
            <div
              className="pointer-events-none md:hidden absolute h-4 w-4 -ml-2 -mt-2 rounded-full border-2 border-violet-400 bg-violet-500/30 shadow"
              style={{ left: `${cursorPos.x * 100}%`, top: `${cursorPos.y * 100}%` }}
            />
          )}
        </div>

        {stage !== "connected" && (
          <div className="p-6 text-center max-w-md space-y-3">
            {stage === "error" ? <ShieldAlert className="h-8 w-8 text-red-400 mx-auto" /> : null}
            <p className="text-sm font-medium text-[#f4f4f6]">
              {statusMessage ||
                (ru ? "Готово к подключению по WebRTC" : "Ready to connect via WebRTC")}
            </p>
            <p className="text-xs text-[#a1a1aa] leading-relaxed">
              {ru
                ? "Видео передаётся напрямую P2P по WebRTC. Если на ПК включён «Доверенный доступ», экран откроется сразу без окна подтверждения."
                : "Video streams directly peer-to-peer over WebRTC. Enable Unattended Access in VANTA on your PC for instant connection."}
            </p>
            {(stage === "idle" || stage === "ended" || stage === "error") && (
              <Button variant="primary" onClick={startSession}>
                <Play className="h-4 w-4" />
                {ru ? "Подключиться к экрану" : "Connect to Desktop"}
              </Button>
            )}
          </div>
        )}

        {showStats && stage === "connected" && (
          <div className="absolute top-3 left-3 rounded-lg bg-black/80 border border-[#2a2a34] px-3 py-1.5 font-mono text-[11px] text-[#e4e4e7] flex flex-wrap gap-x-3 gap-y-1 pointer-events-none">
            <span>RTT: {stats.rttMs != null ? `${stats.rttMs}ms` : "—"}</span>
            <span>FPS: {stats.fps ?? "—"}</span>
            <span>Loss: {stats.packetLossPct != null ? `${stats.packetLossPct}%` : "—"}</span>
            <span>Res: {stats.resolution ?? "—"}</span>
            <span>{stats.mode}</span>
          </div>
        )}
      </div>

      {/* Quick Control Bar */}
      <div className="border-t border-white/[0.07] bg-[#0e0e13] px-2.5 py-2 flex items-center gap-1.5 overflow-x-auto shrink-0">
        <Button
          variant={touchMode === "trackpad" ? "primary" : "secondary"}
          size="sm"
          onClick={() => setTouchMode((m) => (m === "trackpad" ? "direct" : "trackpad"))}
          className="shrink-0"
        >
          {touchMode === "trackpad" ? (
            <MousePointer2 className="h-3.5 w-3.5" />
          ) : (
            <Hand className="h-3.5 w-3.5" />
          )}
          {touchMode === "trackpad" ? (ru ? "Трекпад" : "Trackpad") : ru ? "Касание" : "Direct"}
        </Button>

        <Button
          variant={rightClickMode ? "primary" : "secondary"}
          size="sm"
          onClick={() => setRightClickMode((r) => !r)}
          className="shrink-0"
        >
          <MousePointerClick className="h-3.5 w-3.5" />
          {ru ? "ПКМ" : "R-Click"}
        </Button>

        <Button
          variant={showMobileKeyboard ? "primary" : "secondary"}
          size="sm"
          onClick={() => setShowMobileKeyboard((k) => !k)}
          className="shrink-0"
        >
          <Keyboard className="h-3.5 w-3.5" />
          {ru ? "Текст" : "Type"}
        </Button>

        <Button
          variant="secondary"
          size="sm"
          className="shrink-0"
          onClick={() => sendKeyTap("MetaLeft")}
        >
          Win
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="shrink-0"
          onClick={() => sendKeyCombo("AltLeft", "Tab")}
        >
          Alt+Tab
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="shrink-0"
          onClick={() => sendKeyCombo("ControlLeft", "KeyC")}
        >
          Ctrl+C
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="shrink-0"
          onClick={() => sendKeyCombo("ControlLeft", "KeyV")}
        >
          Ctrl+V
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="shrink-0"
          onClick={() => sendKeyTap("Enter")}
        >
          Enter
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="shrink-0"
          onClick={() => sendKeyTap("Backspace")}
        >
          ⌫
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="shrink-0"
          onClick={() => sendKeyTap("Escape")}
        >
          Esc
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="shrink-0"
          onClick={() => sendInput({ t: "wh", dx: 0, dy: -240 })}
          aria-label="Scroll up"
        >
          <ChevronUp className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="shrink-0"
          onClick={() => sendInput({ t: "wh", dx: 0, dy: 240 })}
          aria-label="Scroll down"
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </Button>
      </div>

      {showMobileKeyboard && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!mobileText) return;
            sendInput({ t: "txt", s: mobileText });
            setMobileText("");
          }}
          className="border-t border-white/[0.07] bg-[#0b0b10] p-2.5 flex gap-2 shrink-0"
        >
          <input
            type="text"
            value={mobileText}
            onChange={(e) => setMobileText(e.target.value)}
            placeholder={ru ? "Введите текст для отправки на ПК…" : "Send text to remote PC…"}
            className="flex-1 h-9 rounded-lg bg-[#14141b] border border-[#282836] px-3 text-sm text-[#f4f4f6]"
          />
          <Button type="submit" variant="primary" size="sm">
            {ru ? "Отправить" : "Send"}
          </Button>
        </form>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {!immersive && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              to={`/devices/${id}`}
              className="inline-flex items-center gap-1.5 text-xs text-[#a1a1aa] hover:text-[#f4f4f6]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {device?.name ?? (ru ? "Устройство" : "Device")}
            </Link>
            <div className="flex items-center gap-2.5 mt-0.5">
              <h1 className="text-lg font-semibold">
                {ru ? "Удалённый рабочий стол" : "Remote Desktop"}
              </h1>
              <Badge
                tone={
                  stage === "connected"
                    ? "online"
                    : stage === "waiting_consent" || stage === "connecting"
                      ? "warning"
                      : "neutral"
                }
              >
                {stage === "connected"
                  ? ru
                    ? "Подключено"
                    : "Connected"
                  : stage === "waiting_consent"
                    ? ru
                      ? "Ожидание"
                      : "Pending"
                    : stage}
              </Badge>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Stream quality preset"
              value={quality}
              onChange={(e) => {
                const v = e.target.value as typeof quality;
                setQuality(v);
                sendInput({ t: "q", preset: v });
              }}
              className="h-8 rounded-lg bg-[#141418] border border-[#272732] px-2.5 text-xs text-[#e4e4e7]"
            >
              <option value="high">{ru ? "Качество: Высокое (1080p)" : "Quality: High"}</option>
              <option value="auto">{ru ? "Качество: Авто" : "Quality: Auto"}</option>
              <option value="balanced">
                {ru ? "Качество: Баланс (720p)" : "Quality: Balanced"}
              </option>
              <option value="low">{ru ? "Качество: Эконом" : "Quality: Low"}</option>
            </select>

            <Button variant="secondary" size="sm" onClick={() => setShowStats((s) => !s)}>
              <Activity className="h-3.5 w-3.5" />
              {ru ? "Статистика" : "Stats"}
            </Button>

            <Button variant="primary" size="sm" onClick={toggleFullscreen}>
              <Maximize2 className="h-3.5 w-3.5" />
              {ru ? "На весь экран" : "Fullscreen"}
            </Button>

            {stage === "idle" || stage === "ended" || stage === "error" ? (
              <Button variant="primary" size="sm" onClick={startSession}>
                <Play className="h-3.5 w-3.5" />
                {ru ? "Подключиться" : "Connect"}
              </Button>
            ) : (
              <Button
                variant="danger"
                size="sm"
                onClick={async () => {
                  await cleanup(true);
                  setStage("ended");
                  setStatusMessage(ru ? "Сессия завершена" : "Session ended");
                }}
              >
                <PhoneOff className="h-3.5 w-3.5" />
                {ru ? "Завершить" : "End"}
              </Button>
            )}
          </div>
        </div>
      )}

      {immersive ? (
        viewportContent
      ) : (
        <Card className="p-0 border-0 bg-transparent">{viewportContent}</Card>
      )}
    </div>
  );
}
