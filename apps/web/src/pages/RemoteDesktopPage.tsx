import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowLeft,
  Hand,
  Keyboard,
  Maximize2,
  Minimize2,
  MousePointer2,
  MousePointerClick,
  PhoneOff,
  Play,
  ShieldAlert,
  SlidersHorizontal,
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
  const [quality, setQuality] = useState<"auto" | "high" | "balanced" | "low">("auto");
  const [showStats, setShowStats] = useState(false);
  const [immersive, setImmersive] = useState(false);
  const [hudOpen, setHudOpen] = useState(false);
  const [fitMode, setFitMode] = useState<"contain" | "cover">("contain");
  const [touchMode, setTouchMode] = useState<"trackpad" | "direct">("trackpad");
  const [rightClickMode, setRightClickMode] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [mobileText, setMobileText] = useState("");
  const [showMobileKeyboard, setShowMobileKeyboard] = useState(false);
  const [cursorPos, setCursorPos] = useState({ x: 0.5, y: 0.5 });
  const [cursorPressed, setCursorPressed] = useState(false);
  const [isHoldDragging, setIsHoldDragging] = useState(false);
  const [videoBox, setVideoBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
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

  // Gesture state refs for silky mobile trackpad, 2-finger scroll & hold-drag
  const cursorRef = useRef({ x: 0.5, y: 0.5 });
  const gestureRef = useRef<{
    fingers: number;
    lastX: number;
    lastY: number;
    startTime: number;
    moved: boolean;
    dragging: boolean;
    longPressTimer: ReturnType<typeof setTimeout> | null;
    lastScrollAt: number;
  } | null>(null);
  const scrollRailYRef = useRef<number | null>(null);

  const sendInput = useCallback((msg: InputMessage) => {
    const dc = dcRef.current;
    if (dc && dc.readyState === "open") {
      dc.send(JSON.stringify(msg));
    }
  }, []);

  const flashClick = useCallback(() => {
    setCursorPressed(true);
    setTimeout(() => setCursorPressed(false), 140);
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

  const toggleFullscreen = async () => {
    const next = !immersive;
    setImmersive(next);
    if (next) setHudOpen(false);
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

  // Compute the exact rendered video content rectangle (excluding black letterbox bars)
  const getRenderedVideoBox = useCallback(() => {
    const video = videoRef.current;
    if (!video) return null;
    const rect = video.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const vw = video.videoWidth || 16;
    const vh = video.videoHeight || 9;
    const videoAspect = vw / vh;
    const boxAspect = rect.width / rect.height;
    const isCover = fitMode === "cover" && immersive;

    let width = rect.width;
    let height = rect.height;
    let offsetX = 0;
    let offsetY = 0;

    if (isCover ? boxAspect > videoAspect : boxAspect < videoAspect) {
      width = rect.width;
      height = rect.width / videoAspect;
      offsetY = (rect.height - height) / 2;
    } else {
      height = rect.height;
      width = rect.height * videoAspect;
      offsetX = (rect.width - width) / 2;
    }

    return {
      rectLeft: rect.left + offsetX,
      rectTop: rect.top + offsetY,
      left: offsetX,
      top: offsetY,
      width,
      height,
    };
  }, [fitMode, immersive]);

  const syncVideoBox = useCallback(() => {
    const box = getRenderedVideoBox();
    if (box) {
      setVideoBox({ left: box.left, top: box.top, width: box.width, height: box.height });
    }
  }, [getRenderedVideoBox]);

  useEffect(() => {
    syncVideoBox();
    const onResize = () => {
      syncVideoBox();
      setTimeout(syncVideoBox, 120);
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
    };
  }, [syncVideoBox, immersive, fitMode, stage]);

  // --- Desktop mouse events (ignored for touch so native touch handler drives mobile gestures) ---
  const normMouse = (clientX: number, clientY: number, el: HTMLElement) => {
    const box = getRenderedVideoBox();
    if (box && box.width > 0 && box.height > 0) {
      const x = Math.max(0, Math.min(1, (clientX - box.rectLeft) / box.width));
      const y = Math.max(0, Math.min(1, (clientY - box.rectTop) / box.height));
      return { x, y };
    }
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y };
  };

  const handleMouseDown = (e: React.PointerEvent<HTMLVideoElement>) => {
    if (stage !== "connected" || e.pointerType === "touch") return;
    const { x, y } = normMouse(e.clientX, e.clientY, e.currentTarget);
    cursorRef.current = { x, y };
    const btn = (rightClickMode ? 2 : e.button === 2 ? 2 : e.button === 1 ? 1 : 0) as 0 | 1 | 2;
    sendInput({ t: "md", b: btn, x, y });
  };

  const handleMouseMove = (e: React.PointerEvent<HTMLVideoElement>) => {
    if (stage !== "connected" || e.pointerType === "touch") return;
    const { x, y } = normMouse(e.clientX, e.clientY, e.currentTarget);
    cursorRef.current = { x, y };
    sendInput({ t: "mm", x, y });
  };

  const handleMouseUp = (e: React.PointerEvent<HTMLVideoElement>) => {
    if (stage !== "connected" || e.pointerType === "touch") return;
    const { x, y } = normMouse(e.clientX, e.clientY, e.currentTarget);
    const btn = (rightClickMode ? 2 : e.button === 2 ? 2 : e.button === 1 ? 1 : 0) as 0 | 1 | 2;
    sendInput({ t: "mu", b: btn, x, y });
  };

  const handleWheel = (e: React.WheelEvent<HTMLVideoElement>) => {
    if (stage !== "connected") return;
    sendInput({ t: "wh", dx: Math.round(e.deltaX), dy: Math.round(e.deltaY) });
  };

  // --- Rich mobile touch handler: 1-finger trackpad w/ acceleration, hold-drag, 2-finger smooth scroll & 2-finger right-click ---
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (stage !== "connected") return;
    const count = e.touches.length;
    const t0 = e.touches[0]!;
    const cx = count >= 2 ? (t0.clientX + e.touches[1]!.clientX) / 2 : t0.clientX;
    const cy = count >= 2 ? (t0.clientY + e.touches[1]!.clientY) / 2 : t0.clientY;

    if (gestureRef.current?.longPressTimer) {
      clearTimeout(gestureRef.current.longPressTimer);
    }

    if (touchMode === "direct" && count === 1 && videoRef.current) {
      const { x, y } = normMouse(t0.clientX, t0.clientY, videoRef.current);
      cursorRef.current = { x, y };
      setCursorPos({ x, y });
      const btn = (rightClickMode ? 2 : 0) as 0 | 1 | 2;
      sendInput({ t: "md", b: btn, x, y });
      flashClick();
      gestureRef.current = {
        fingers: 1,
        lastX: cx,
        lastY: cy,
        startTime: performance.now(),
        moved: false,
        dragging: true,
        longPressTimer: null,
        lastScrollAt: 0,
      };
      return;
    }

    let longPressTimer: ReturnType<typeof setTimeout> | null = null;
    if (count === 1 && touchMode === "trackpad") {
      longPressTimer = setTimeout(() => {
        if (gestureRef.current && !gestureRef.current.moved && gestureRef.current.fingers === 1) {
          gestureRef.current.dragging = true;
          setIsHoldDragging(true);
          const { x, y } = cursorRef.current;
          sendInput({ t: "md", b: 0, x, y });
        }
      }, 450);
    }

    gestureRef.current = {
      fingers: count,
      lastX: cx,
      lastY: cy,
      startTime: performance.now(),
      moved: false,
      dragging: false,
      longPressTimer,
      lastScrollAt: 0,
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (stage !== "connected" || !gestureRef.current) return;
    const g = gestureRef.current;
    const count = e.touches.length;
    const t0 = e.touches[0]!;
    const cx = count >= 2 ? (t0.clientX + e.touches[1]!.clientX) / 2 : t0.clientX;
    const cy = count >= 2 ? (t0.clientY + e.touches[1]!.clientY) / 2 : t0.clientY;
    const dx = cx - g.lastX;
    const dy = cy - g.lastY;
    g.lastX = cx;
    g.lastY = cy;

    if (Math.hypot(dx, dy) > 2.5) {
      g.moved = true;
      if (g.longPressTimer) {
        clearTimeout(g.longPressTimer);
        g.longPressTimer = null;
      }
    }

    // Two-finger smooth scroll
    if (count >= 2) {
      g.fingers = 2;
      const now = performance.now();
      if (now - g.lastScrollAt >= 28 && Math.abs(dy) > 1.5) {
        g.lastScrollAt = now;
        sendInput({ t: "wh", dx: 0, dy: Math.round(-dy * 4.5) });
      }
      return;
    }

    if (touchMode === "direct" && videoRef.current) {
      const { x, y } = normMouse(t0.clientX, t0.clientY, videoRef.current);
      cursorRef.current = { x, y };
      setCursorPos({ x, y });
      sendInput({ t: "mm", x, y });
      return;
    }

    // Trackpad pointer movement scaled strictly to the actual rendered video size
    const box = getRenderedVideoBox();
    const w = Math.max(200, box?.width ?? 360);
    const h = Math.max(120, box?.height ?? 200);
    const speed = Math.hypot(dx, dy);
    const accel = speed > 14 ? 2.0 : speed > 6 ? 1.45 : 1.0;
    const nx = Math.max(0, Math.min(1, cursorRef.current.x + (dx * accel) / w));
    const ny = Math.max(0, Math.min(1, cursorRef.current.y + (dy * accel) / h));
    cursorRef.current = { x: nx, y: ny };
    setCursorPos({ x: nx, y: ny });
    sendInput({ t: "mm", x: nx, y: ny });
  };

  const handleTouchEnd = () => {
    const g = gestureRef.current;
    if (!g) return;
    if (g.longPressTimer) clearTimeout(g.longPressTimer);
    gestureRef.current = null;

    const { x, y } = cursorRef.current;
    if (g.dragging) {
      const btn = (touchMode === "direct" && rightClickMode ? 2 : 0) as 0 | 1 | 2;
      sendInput({ t: "mu", b: btn, x, y });
      setIsHoldDragging(false);
      return;
    }

    const elapsed = performance.now() - g.startTime;
    if (!g.moved && elapsed < 320) {
      // 2-finger tap = right click; 1-finger tap = left click (or right click if ПКМ toggle active)
      const btn = (g.fingers >= 2 || rightClickMode ? 2 : 0) as 0 | 1 | 2;
      flashClick();
      sendInput({ t: "md", b: btn, x, y });
      setTimeout(() => sendInput({ t: "mu", b: btn, x, y }), 35);
    }
  };

  // Dedicated one-handed thumb scroll rail
  const handleRailTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    scrollRailYRef.current = e.touches[0]!.clientY;
  };
  const handleRailTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (scrollRailYRef.current == null) return;
    const y = e.touches[0]!.clientY;
    const dy = y - scrollRailYRef.current;
    if (Math.abs(dy) >= 4) {
      scrollRailYRef.current = y;
      sendInput({ t: "wh", dx: 0, dy: Math.round(dy * 5) });
    }
  };
  const handleRailTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    scrollRailYRef.current = null;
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
          ? "fixed inset-0 z-50 bg-black overflow-hidden overscroll-none"
          : "overflow-hidden rounded-xl border border-[#222229] bg-[#060608] overscroll-none"
      }
    >
      {/* Floating compact HUD toggle in fullscreen (video gets 100% height & width!) */}
      {immersive && !hudOpen && (
        <div className="absolute top-2 right-2 z-30 flex items-center gap-1.5 safe-top">
          <button
            type="button"
            onClick={() => setHudOpen(true)}
            className="h-8 px-2.5 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-xs font-medium text-[#f4f4f6] inline-flex items-center gap-1.5"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-violet-300" />
            <span>{ru ? "Панель" : "Menu"}</span>
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="Exit fullscreen"
            className="h-8 w-8 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-[#f4f4f6] inline-flex items-center justify-center"
          >
            <Minimize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Floating top overlay bar inside fullscreen when HUD is open */}
      {immersive && hudOpen && (
        <div className="absolute top-0 inset-x-0 z-30 h-11 px-3 bg-[#0a0a10]/88 backdrop-blur-md border-b border-white/[0.1] flex items-center justify-between gap-2 safe-top">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" />
            <span className="text-xs font-semibold truncate">{device?.name ?? "VANTA"}</span>
            {stats.rttMs != null && (
              <span className="font-mono text-[11px] text-[#a1a1aa]">{stats.rttMs}ms</span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setFitMode((f) => (f === "contain" ? "cover" : "contain"))}
            >
              {fitMode === "contain" ? (ru ? "Заполнить" : "Fill") : ru ? "Вписать" : "Fit"}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setZoom((z) => (z <= 1 ? 1 : Number((z - 0.5).toFixed(1))))}
              aria-label="Zoom out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </Button>
            <span className="font-mono text-[11px] text-[#a1a1aa] w-7 text-center">{zoom}x</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setZoom((z) => (z >= 2.5 ? 2.5 : Number((z + 0.5).toFixed(1))))}
              aria-label="Zoom in"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setHudOpen(false)}>
              {ru ? "Скрыть" : "Hide"}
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

      {/* Video canvas + gestures (full 100% height & width in immersive mode!) */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className={`relative bg-[#050507] w-full flex items-center justify-center select-none touch-none overflow-hidden ${
          immersive ? "h-full" : "aspect-video"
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
            onLoadedMetadata={syncVideoBox}
            onResize={syncVideoBox}
            onContextMenu={(e) => e.preventDefault()}
            onPointerMove={handleMouseMove}
            onPointerDown={handleMouseDown}
            onPointerUp={handleMouseUp}
            onWheel={handleWheel}
            className={`w-full h-full ${fitMode === "cover" && immersive ? "object-cover" : "object-contain"} ${stage === "connected" ? "block" : "hidden"}`}
          />

          {/* Crisp Windows-style SVG cursor mapped 1:1 to the actual rendered video rect */}
          {stage === "connected" && (
            <div
              className="pointer-events-none md:hidden absolute z-20 transition-transform duration-75"
              style={{
                left: videoBox ? `${videoBox.left + cursorPos.x * videoBox.width}px` : `${cursorPos.x * 100}%`,
                top: videoBox ? `${videoBox.top + cursorPos.y * videoBox.height}px` : `${cursorPos.y * 100}%`,
                transform: cursorPressed ? "scale(0.88)" : "scale(1)",
              }}
            >
              {(cursorPressed || isHoldDragging) && (
                <span className="absolute -left-2 -top-2 h-5 w-5 rounded-full bg-violet-500/45 border border-violet-300" />
              )}
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <path
                  d="M4 2L19 12.5L12.2 13.7L9.3 20.5L4 2Z"
                  fill={isHoldDragging ? "#a78bfa" : "#ffffff"}
                  stroke="#09090b"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          )}
        </div>

        {/* One-handed thumb scroll rail on the right edge (mobile) */}
        {stage === "connected" && (
          <div
            onTouchStart={handleRailTouchStart}
            onTouchMove={handleRailTouchMove}
            onTouchEnd={handleRailTouchEnd}
            title={ru ? "Полоса прокрутки" : "Scroll rail"}
            className="md:hidden absolute right-1.5 top-1/2 -translate-y-1/2 z-20 h-36 w-6 rounded-full bg-white/[0.08] border border-white/[0.14] backdrop-blur-sm flex flex-col items-center justify-center gap-1.5 touch-none"
          >
            <span className="h-1 w-2.5 rounded-full bg-white/40" />
            <span className="h-6 w-1 rounded-full bg-violet-400/80" />
            <span className="h-1 w-2.5 rounded-full bg-white/40" />
          </div>
        )}

        {stage !== "connected" && (
          <div className="p-6 text-center max-w-md space-y-3">
            {stage === "error" ? <ShieldAlert className="h-8 w-8 text-red-400 mx-auto" /> : null}
            <p className="text-sm font-medium text-[#f4f4f6]">
              {statusMessage ||
                (ru ? "Готово к подключению по WebRTC" : "Ready to connect via WebRTC")}
            </p>
            <p className="text-xs text-[#a1a1aa] leading-relaxed">
              {ru
                ? "1 палец — курсор и тап (долгое нажатие — перетаскивание), 2 пальца — плавный скролл и ПКМ, полоса справа — скролл одним пальцем."
                : "1 finger moves & taps (hold to drag), 2 fingers scroll & right-click, right rail scrolls one-handed."}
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

      {/* Quick Control Bar (hidden in fullscreen until HUD toggled open) */}
      {(!immersive || hudOpen) && (
        <div
          className={
            immersive
              ? "absolute bottom-0 inset-x-0 z-30 border-t border-white/[0.1] bg-[#0a0a10]/88 backdrop-blur-md px-2.5 py-2 flex items-center gap-1.5 overflow-x-auto safe-bottom"
              : "border-t border-white/[0.07] bg-[#0e0e13] px-2.5 py-2 flex items-center gap-1.5 overflow-x-auto shrink-0"
          }
        >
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
      </div>
      )}

      {showMobileKeyboard && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!mobileText) return;
            sendInput({ t: "txt", s: mobileText });
            setMobileText("");
          }}
          className={
            immersive
              ? "absolute bottom-12 inset-x-0 z-30 border-t border-white/[0.1] bg-[#0b0b10]/95 backdrop-blur-md p-2.5 flex gap-2"
              : "border-t border-white/[0.07] bg-[#0b0b10] p-2.5 flex gap-2 shrink-0"
          }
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
