import React from "react";
import { Link } from "react-router";
import { motion } from "motion/react";
import {
  ArrowRight,
  Cpu,
  Download,
  FolderLock,
  Lock,
  Monitor,
  Radio,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { BrandMark, Button } from "../components/ui.tsx";

const FEATURES = [
  {
    icon: Monitor,
    title: "Direct WebRTC Remote Desktop",
    desc: "Peer-to-peer media transport with STUN/TURN fallback, adaptive bitrate, and live RTT/FPS/jitter telemetry.",
  },
  {
    icon: FolderLock,
    title: "Scoped File Manager",
    desc: "Browse, upload, download, rename, and organize only the folders explicitly approved on your Windows machine.",
  },
  {
    icon: Cpu,
    title: "Real System Telemetry",
    desc: "Live CPU, memory, disk, uptime, and network status collected natively by the Windows Agent over persistent WebSockets.",
  },
  {
    icon: ShieldCheck,
    title: "Explicit Owner Consent",
    desc: "Remote access is never silent. Capabilities default to off, every session asks for visible approval, and credentials are revocable.",
  },
  {
    icon: Smartphone,
    title: "Built for iPhone, Android & Desktop",
    desc: "Responsive dark interface with safe-area support, touch pointer controls, and zero horizontal overflow on mobile browsers.",
  },
  {
    icon: Radio,
    title: "Edge Control Plane",
    desc: "Powered by Cloudflare Workers, Durable Objects, D1, and private R2 transfers — no permanently running backend servers.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-dvh bg-[#09090b] text-[#f4f4f6] flex flex-col">
      <header className="sticky top-0 z-30 safe-top bg-[#09090b]/90 backdrop-blur border-b border-[#1c1c22]">
        <div className="mx-auto max-w-6xl h-16 px-4 sm:px-6 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <BrandMark size={26} />
            <span className="text-sm font-semibold tracking-[0.18em]">VANTA</span>
          </Link>
          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              to="/login"
              className="px-3 py-2 text-xs sm:text-sm font-medium text-[#a1a1aa] hover:text-[#f4f4f6] transition-colors"
            >
              Sign in
            </Link>
            <Link to="/register">
              <Button variant="primary" size="sm">
                Get Started
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-[#1b1b21] vanta-grid">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-20 sm:py-28">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: "easeOut" }}
              className="max-w-3xl"
            >
              <div className="inline-flex items-center gap-2 rounded-full border border-[#272732] bg-[#121217] px-3 py-1 text-xs text-[#c4b5fd] mb-6">
                <Lock className="h-3 w-3" />
                <span>Free for Windows 10 &amp; 11 · Cloudflare-native</span>
              </div>

              <h1 className="text-4xl sm:text-6xl font-semibold tracking-tight leading-[1.06] text-[#f4f4f6]">
                REMOTE ACCESS.
                <br />
                <span className="text-[#a1a1aa]">WITHOUT LIMITS.</span>
              </h1>

              <p className="mt-6 max-w-xl text-base sm:text-lg leading-relaxed text-[#a1a1aa]">
                Connect your Windows desktops and laptops to a private control plane and access them
                securely from iPhone, Android, or any desktop browser — with explicit owner consent
                on every session.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link to="/register">
                  <Button variant="primary" size="lg">
                    Create Free Account
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <a href="#windows-agent">
                  <Button variant="secondary" size="lg">
                    <Download className="h-4 w-4" />
                    Windows Agent
                  </Button>
                </a>
              </div>
            </motion.div>

            {/* Architectural topology summary */}
            <div className="mt-16 grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                {
                  step: "01",
                  title: "Install Windows Agent",
                  body: "Self-contained .NET 10 WPF app. Runs in your user session — never Session 0, never hidden.",
                },
                {
                  step: "02",
                  title: "Pair with Single-Use Code",
                  body: "8-character time-limited code links your PC and issues a DPAPI-encrypted revocable credential.",
                },
                {
                  step: "03",
                  title: "Monitor & Connect",
                  body: "Track real hardware metrics, manage approved folders, or launch consent-gated WebRTC desktop.",
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="rounded-xl border border-[#222229] bg-[#111114]/90 p-5"
                >
                  <span className="font-mono text-xs text-violet-400">{item.step}</span>
                  <h2 className="mt-2 text-sm font-semibold text-[#f4f4f6]">{item.title}</h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#a1a1aa]">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Capabilities */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 py-20">
          <div className="max-w-xl mb-12">
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
              Engineered for control and clarity
            </h2>
            <p className="mt-3 text-sm text-[#a1a1aa] leading-relaxed">
              Every component is built around verifiable security boundaries, real hardware
              telemetry, and low-overhead transport.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {FEATURES.map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="rounded-xl border border-[#202028] bg-[#101013] p-5 hover:border-[#2e2e3a] transition-colors"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#17171d] border border-[#272732] text-violet-400">
                  <Icon className="h-4 w-4" />
                </div>
                <h3 className="mt-4 text-sm font-semibold text-[#f4f4f6]">{title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#a1a1aa]">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Windows Agent callout */}
        <section id="windows-agent" className="border-t border-[#1b1b21] bg-[#0c0c0f]">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-16 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="max-w-xl">
              <p className="font-mono text-xs uppercase tracking-widest text-violet-400">
                Windows 10 / 11 · x64
              </p>
              <h2 className="mt-2 text-2xl font-semibold">VANTA Desktop Agent</h2>
              <p className="mt-2 text-sm text-[#a1a1aa] leading-relaxed">
                Install per-user via the Windows MSI installer or run the self-contained{" "}
                <code className="font-mono text-xs text-[#e4e4e7]">VANTA.exe</code> executable. No
                separate .NET runtime required.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link to="/register">
                <Button variant="primary" size="lg">
                  Open Dashboard
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#1a1a20] py-8 safe-bottom">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#94949f]">
          <div className="flex items-center gap-2">
            <BrandMark size={18} />
            <span>VANTA — Remote Access. Without Limits.</span>
          </div>
          <div className="flex items-center gap-5">
            <Link to="/login" className="hover:text-[#e4e4e7]">
              Sign in
            </Link>
            <Link to="/register" className="hover:text-[#e4e4e7]">
              Create account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
