using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text;
using System.Text.Json;
using SIPSorcery.Net;
using SIPSorceryMedia.Abstractions;
using SIPSorceryMedia.Encoders;
using Vanta.Agent.Core.Network;
using Vanta.Agent.Core.Protocol;
using Vanta.Agent.Core.Sessions;
using Vanta.Agent.Core.SystemInfo;

namespace Vanta.Agent.RemoteDesktop;

/// <summary>
/// WebRTC answerer for consent-gated remote desktop sessions.
/// Uses SIPSorcery for ICE/DTLS/SRTP/SCTP and SIPSorceryMedia.Encoders (libvpx VP8)
/// for video encoding with adaptive quality presets.
/// </summary>
public sealed class WebRtcDesktopHost(SessionManager sessions) : IRtcSignalHandler, IDisposable
{
    private sealed class PeerSession : IDisposable
    {
        public required RTCPeerConnection Peer { get; init; }
        public required CancellationTokenSource Cts { get; init; }
        public string QualityPreset { get; set; } = "auto";
        public RTCDataChannel? DataChannel { get; set; }

        public void Dispose()
        {
            Cts.Cancel();
            Cts.Dispose();
            Peer.close();
            Peer.Dispose();
        }
    }

    private readonly ConcurrentDictionary<string, PeerSession> _peers = new();
    private readonly DesktopCapturer _capturer = new();

    public async Task OnOfferAsync(SdpPayload offer, Func<string, object, Task> sendSignal, CancellationToken ct)
    {
        var active = sessions.ActiveSessions.FirstOrDefault(s => s.SessionId == offer.SessionId && s.Kind == "desktop");
        if (active is null) return;

        EndSession(offer.SessionId);

        var iceServers = new List<RTCIceServer>();
        foreach (var s in active.IceServers)
        {
            var urls = s.Urls.ValueKind == JsonValueKind.Array
                ? string.Join(",", s.Urls.EnumerateArray().Select(u => u.GetString()).Where(u => !string.IsNullOrEmpty(u)))
                : s.Urls.GetString() ?? "";
            if (string.IsNullOrEmpty(urls)) continue;
            iceServers.Add(new RTCIceServer { urls = urls, username = s.Username, credential = s.Credential });
        }

        var config = new RTCConfiguration { iceServers = iceServers };
        var pc = new RTCPeerConnection(config);
        var peerCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var state = new PeerSession { Peer = pc, Cts = peerCts };
        _peers[offer.SessionId] = state;

        var videoFormat = new SDPAudioVideoMediaFormat(new VideoFormat(VideoCodecsEnum.VP8, 96, 90000));
        var videoTrack = new MediaStreamTrack(SDPMediaTypesEnum.video, false, [videoFormat], MediaStreamStatusEnum.SendOnly);
        pc.addTrack(videoTrack);

        pc.onicecandidate += (candidate) =>
        {
            _ = sendSignal("rtc.ice", new
            {
                sessionId = offer.SessionId,
                candidate = candidate?.candidate,
                sdpMid = candidate?.sdpMid,
                sdpMLineIndex = candidate?.sdpMLineIndex,
            });
        };

        pc.ondatachannel += (dc) =>
        {
            state.DataChannel = dc;
            dc.onmessage += (_, _, data) => HandleInputMessage(state, data);
        };

        pc.onconnectionstatechange += (connState) =>
        {
            if (connState == RTCPeerConnectionState.connected)
            {
                PowerManager.WakeDisplay();
                _ = Task.Run(() => RunCaptureLoopAsync(offer.SessionId, state, peerCts.Token), peerCts.Token);
            }
            else if (connState is RTCPeerConnectionState.failed or RTCPeerConnectionState.closed)
            {
                EndSession(offer.SessionId);
            }
        };

        var remoteDesc = new RTCSessionDescriptionInit { type = RTCSdpType.offer, sdp = offer.Sdp };
        var setRes = pc.setRemoteDescription(remoteDesc);
        if (setRes != SetDescriptionResultEnum.OK)
        {
            EndSession(offer.SessionId);
            return;
        }

        var answer = pc.createAnswer();
        await pc.setLocalDescription(answer);
        await sendSignal("rtc.answer", new { sessionId = offer.SessionId, sdp = answer.sdp });
    }

    public Task OnIceCandidateAsync(IceCandidatePayload candidate, CancellationToken ct)
    {
        if (_peers.TryGetValue(candidate.SessionId, out var state) && !string.IsNullOrEmpty(candidate.Candidate))
        {
            state.Peer.addIceCandidate(new RTCIceCandidateInit
            {
                candidate = candidate.Candidate,
                sdpMid = candidate.SdpMid,
                sdpMLineIndex = (ushort)(candidate.SdpMLineIndex ?? 0),
            });
        }
        return Task.CompletedTask;
    }

    public void EndSession(string sessionId)
    {
        if (_peers.TryRemove(sessionId, out var state))
        {
            state.Dispose();
        }
    }

    private async Task RunCaptureLoopAsync(string sessionId, PeerSession state, CancellationToken ct)
    {
        VpxVideoEncoder? encoder = null;
        int encW = 0;
        int encH = 0;
        var sw = Stopwatch.StartNew();
        var keyframeSw = Stopwatch.StartNew();
        long frameCount = 0;

        try
        {
            while (!ct.IsCancellationRequested && _peers.ContainsKey(sessionId))
            {
                var (maxW, maxH, targetFps) = state.QualityPreset switch
                {
                    "high" => (1600, 896, 24),
                    "balanced" => (1280, 720, 18),
                    "low" => (896, 512, 12),
                    _ => (1280, 720, 20),
                };

                var t0 = Stopwatch.GetTimestamp();
                var (w, h, bgr) = _capturer.CapturePrimaryScreen(maxW, maxH);
                if (w > 0 && h > 0 && bgr.Length > 0)
                {
                    if (encoder is null || w != encW || h != encH)
                    {
                        encoder?.Dispose();
                        encoder = new VpxVideoEncoder();
                        encW = w;
                        encH = h;
                        encoder.ForceKeyFrame();
                        keyframeSw.Restart();
                    }
                    else if (keyframeSw.ElapsedMilliseconds >= 3000)
                    {
                        encoder.ForceKeyFrame();
                        keyframeSw.Restart();
                    }

                    var encoded = encoder.EncodeVideo(w, h, bgr, VideoPixelFormatsEnum.Bgr, VideoCodecsEnum.VP8);
                    if (encoded is { Length: > 0 })
                    {
                        uint durationRtp = (uint)(90000 / Math.Max(1, targetFps));
                        state.Peer.SendVideo(durationRtp, encoded);
                        frameCount++;
                    }
                }

                var elapsedMs = Stopwatch.GetElapsedTime(t0).TotalMilliseconds;
                if (sw.ElapsedMilliseconds >= 2000 && state.DataChannel?.readyState == RTCDataChannelState.open)
                {
                    var fps = Math.Round(frameCount / Math.Max(0.1, sw.Elapsed.TotalSeconds), 1);
                    var msg = JsonSerializer.Serialize(new
                    {
                        t = "stats",
                        fps,
                        encodeMs = Math.Round(elapsedMs, 1),
                        bitrateKbps = 0,
                        width = w,
                        height = h,
                    });
                    state.DataChannel.send(msg);
                    frameCount = 0;
                    sw.Restart();
                }

                int delayMs = Math.Max(5, (1000 / targetFps) - (int)elapsedMs);
                try { await Task.Delay(delayMs, ct); } catch (OperationCanceledException) { break; }
            }
        }
        finally
        {
            encoder?.Dispose();
        }
    }

    private static void HandleInputMessage(PeerSession state, byte[] data)
    {
        try
        {
            using var doc = JsonDocument.Parse(Encoding.UTF8.GetString(data));
            var root = doc.RootElement;
            var t = root.TryGetProperty("t", out var te) ? te.GetString() : null;
            switch (t)
            {
                case "mm":
                    InputInjector.MoveMouse(root.GetProperty("x").GetDouble(), root.GetProperty("y").GetDouble());
                    break;
                case "md":
                    InputInjector.MouseButton(root.GetProperty("b").GetInt32(), true,
                        root.GetProperty("x").GetDouble(), root.GetProperty("y").GetDouble());
                    break;
                case "mu":
                    InputInjector.MouseButton(root.GetProperty("b").GetInt32(), false,
                        root.GetProperty("x").GetDouble(), root.GetProperty("y").GetDouble());
                    break;
                case "wh":
                    InputInjector.MouseWheel(root.GetProperty("dy").GetInt32());
                    break;
                case "kd":
                    InputInjector.KeyEvent(root.GetProperty("code").GetString() ?? "", true);
                    break;
                case "ku":
                    InputInjector.KeyEvent(root.GetProperty("code").GetString() ?? "", false);
                    break;
                case "txt":
                    InputInjector.TypeUnicodeText(root.GetProperty("s").GetString() ?? "");
                    break;
                case "q":
                    state.QualityPreset = root.GetProperty("preset").GetString() ?? "auto";
                    break;
                case "ping":
                    if (state.DataChannel?.readyState == RTCDataChannelState.open)
                    {
                        var ts = root.GetProperty("ts").GetDouble();
                        state.DataChannel.send(JsonSerializer.Serialize(new { t = "pong", ts }));
                    }
                    break;
            }
        }
        catch
        {
            // Ignore malformed input frames.
        }
    }

    public void Dispose()
    {
        foreach (var id in _peers.Keys.ToList()) EndSession(id);
    }
}
