import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowLeft,
  Keyboard,
  Maximize2,
  MousePointerClick,
  PhoneOff,
  Play,
  ShieldAlert,
} from "lucide-react";
import type { InputMessage, SignalingServerMessage } from "@vanta/protocol";
import { ApiError, api } from "../lib/api.ts";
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
  const { pushToast } = useUiStore();
  const deviceQuery = useQuery({
    queryKey: ["device", id],
    queryFn: () => api.getDevice(id),
    enabled: Boolean(id),
  });

  const [stage, setStage] = useState<Stage>("idle");
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [quality, setQuality] = useState<"auto" | "high" | "balanced" | "low">("auto");
  const [showStats, setShowStats] = useState(true);
  const [rightClickMode, setRightClickMode] = useState(false);
  const [mobileText, setMobileText] = useState("");
  const [showMobileKeyboard, setShowMobileKeyboard] = useState(false);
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

  const sendInput = useCallback((msg: InputMessage) => {
    const dc = dcRef.current;
    if (dc && dc.readyState === "open") {
      dc.send(JSON.stringify(msg));
    }
  }, []);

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

  // Poll real WebRTC statistics every second while connected.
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
    setStatusMessage("Requesting remote desktop session…");

    try {
      const { session, iceServers } = await api.createSession(id, "desktop");
      sessionIdRef.current = session.id;
      setStage("waiting_consent");
      setStatusMessage("Waiting for approval on the Windows computer…");

      const ws = new WebSocket(wsUrl(`/ws/signaling?sessionId=${session.id}`));
      wsRef.current = ws;

      const startPeer = async () => {
        setStage("connecting");
        setStatusMessage("Negotiating WebRTC peer connection…");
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
            setStatusMessage("Connected");
          } else if (
            pc.iceConnectionState === "failed" ||
            pc.iceConnectionState === "disconnected"
          ) {
            setStatusMessage("Connection interrupted — attempting ICE recovery…");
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
              setStatusMessage(`Session denied (${msg.d.reason ?? "declined on device"})`);
              await cleanup(false);
            } else if (msg.d.status === "ended" || msg.d.status === "expired") {
              setStage("ended");
              setStatusMessage(`Session ended (${msg.d.reason ?? msg.d.status})`);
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
      const msg = err instanceof ApiError ? err.message : "Failed to start remote desktop session";
      setStatusMessage(msg);
      pushToast({ title: "Remote Desktop unavailable", description: msg, tone: "danger" });
    }
  };

  const normCoords = (e: React.PointerEvent<HTMLVideoElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLVideoElement>) => {
    if (stage !== "connected") return;
    const { x, y } = normCoords(e);
    sendInput({ t: "mm", x, y });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLVideoElement>) => {
    if (stage !== "connected") return;
    const { x, y } = normCoords(e);
    const btn = (rightClickMode ? 2 : e.button === 2 ? 2 : e.button === 1 ? 1 : 0) as 0 | 1 | 2;
    sendInput({ t: "md", b: btn, x, y });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLVideoElement>) => {
    if (stage !== "connected") return;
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to={`/devices/${id}`}
            className="inline-flex items-center gap-1.5 text-xs text-[#a1a1aa] hover:text-[#f4f4f6]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {device?.name ?? "Device"}
          </Link>
          <div className="flex items-center gap-2.5 mt-0.5">
            <h1 className="text-lg font-semibold">Remote Desktop</h1>
            <Badge
              tone={
                stage === "connected"
                  ? "online"
                  : stage === "waiting_consent" || stage === "connecting"
                    ? "warning"
                    : "neutral"
              }
            >
              {stage.replace("_", " ")}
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
            <option value="auto">Quality: Auto</option>
            <option value="high">Quality: High</option>
            <option value="balanced">Quality: Balanced</option>
            <option value="low">Quality: Low bandwidth</option>
          </select>

          <Button variant="ghost" size="sm" onClick={() => setShowStats((s) => !s)}>
            <Activity className="h-3.5 w-3.5" />
            Stats
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => containerRef.current?.requestFullscreen?.().catch(() => {})}
            title="Fullscreen"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </Button>

          {stage === "idle" || stage === "ended" || stage === "error" ? (
            <Button variant="primary" size="sm" onClick={startSession}>
              <Play className="h-3.5 w-3.5" />
              Connect
            </Button>
          ) : (
            <Button
              variant="danger"
              size="sm"
              onClick={async () => {
                await cleanup(true);
                setStage("ended");
                setStatusMessage("Session ended");
              }}
            >
              <PhoneOff className="h-3.5 w-3.5" />
              End Session
            </Button>
          )}
        </div>
      </div>

      {/* Viewport */}
      <Card className="overflow-hidden">
        <div
          ref={containerRef}
          className="relative bg-[#060608] aspect-video w-full flex items-center justify-center select-none touch-none"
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

          {stage !== "connected" && (
            <div className="p-6 text-center max-w-md space-y-3">
              {stage === "error" ? <ShieldAlert className="h-8 w-8 text-red-400 mx-auto" /> : null}
              <p className="text-sm font-medium text-[#f4f4f6]">
                {statusMessage || "Ready to connect via WebRTC"}
              </p>
              <p className="text-xs text-[#a1a1aa] leading-relaxed">
                Remote desktop requires explicit consent on the Windows computer. Video frames
                stream directly peer-to-peer over WebRTC (with TURN relay fallback when configured).
              </p>
              {(stage === "idle" || stage === "ended" || stage === "error") && (
                <Button variant="primary" onClick={startSession}>
                  <Play className="h-4 w-4" />
                  Request Remote Desktop Session
                </Button>
              )}
            </div>
          )}

          {showStats && stage === "connected" && (
            <div className="absolute top-3 left-3 rounded-lg bg-black/75 border border-[#2a2a34] px-3 py-2 font-mono text-[11px] text-[#e4e4e7] flex flex-wrap gap-x-4 gap-y-1">
              <span>RTT: {stats.rttMs != null ? `${stats.rttMs}ms` : "—"}</span>
              <span>ICE: {stats.iceSetupMs != null ? `${stats.iceSetupMs}ms` : "—"}</span>
              <span>FPS: {stats.fps ?? "—"}</span>
              <span>Loss: {stats.packetLossPct != null ? `${stats.packetLossPct}%` : "—"}</span>
              <span>Jitter: {stats.jitterMs != null ? `${stats.jitterMs}ms` : "—"}</span>
              <span>Res: {stats.resolution ?? "—"}</span>
              <span>Mode: {stats.mode}</span>
            </div>
          )}
        </div>

        {/* Mobile / touch toolbar */}
        <div className="border-t border-[#1e1e26] bg-[#101014] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button
              variant={rightClickMode ? "primary" : "secondary"}
              size="sm"
              onClick={() => setRightClickMode((r) => !r)}
            >
              <MousePointerClick className="h-3.5 w-3.5" />
              {rightClickMode ? "Right-click ON" : "Right-click"}
            </Button>
            <Button
              variant={showMobileKeyboard ? "primary" : "secondary"}
              size="sm"
              onClick={() => setShowMobileKeyboard((k) => !k)}
            >
              <Keyboard className="h-3.5 w-3.5" />
              Type Text
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                sendInput({ t: "kd", code: "Escape", key: "Escape" });
                sendInput({ t: "ku", code: "Escape", key: "Escape" });
              }}
            >
              Esc
            </Button>
          </div>
          <span className="text-[11px] text-[#71717a]">Touch drag moves cursor · Tap clicks</span>
        </div>

        {showMobileKeyboard && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!mobileText) return;
              sendInput({ t: "txt", s: mobileText });
              setMobileText("");
            }}
            className="border-t border-[#1e1e26] bg-[#0d0d11] p-3 flex gap-2"
          >
            <input
              type="text"
              value={mobileText}
              onChange={(e) => setMobileText(e.target.value)}
              placeholder="Send text to remote Windows session…"
              className="flex-1 h-9 rounded-lg bg-[#141418] border border-[#272732] px-3 text-sm text-[#f4f4f6]"
            />
            <Button type="submit" variant="primary" size="sm">
              Send
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
}
