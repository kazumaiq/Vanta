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
import { BrandMark, Button, GoogleMark, LanguageSwitcher } from "../components/ui.tsx";
import { useT } from "../lib/i18n.ts";

const FEATURE_ICONS = [Monitor, FolderLock, Cpu, ShieldCheck, Smartphone, Radio];

export default function LandingPage() {
  const { t } = useT();

  return (
    <div className="min-h-dvh bg-[#070709] text-[#f4f4f6] flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 safe-top bg-[#070709]/85 backdrop-blur-md border-b border-white/[0.06]">
        <div className="mx-auto max-w-6xl h-16 px-4 sm:px-6 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5">
            <BrandMark size={28} />
            <span className="text-sm font-semibold tracking-[0.2em] text-[#f4f4f6]">VANTA</span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <LanguageSwitcher />
            <Link
              to="/login"
              className="hidden sm:inline-flex px-3 py-2 text-xs sm:text-sm font-medium text-[#b4b4be] hover:text-[#f4f4f6] transition-colors"
            >
              {t.nav.signIn}
            </Link>
            <Link to="/register">
              <Button variant="primary" size="sm">
                {t.nav.getStarted}
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-white/[0.06] vanta-hero-bg">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-16 pb-20 sm:pt-24 sm:pb-28">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
              {/* Left Copy */}
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, ease: "easeOut" }}
                className="lg:col-span-6"
              >
                <div className="inline-flex items-center gap-2 rounded-full border border-violet-500/25 bg-violet-500/10 px-3.5 py-1 text-xs font-medium text-violet-200 mb-6">
                  <Lock className="h-3 w-3 text-violet-300" />
                  <span>{t.landing.badge}</span>
                </div>

                <h1 className="text-4xl sm:text-5xl xl:text-[3.5rem] font-bold tracking-[-0.03em] leading-[1.06] text-[#f8f8fa]">
                  {t.landing.heroLine1}
                  <br />
                  <span className="bg-gradient-to-r from-[#d4d4dc] via-[#a78bfa] to-[#7c3aed] bg-clip-text text-transparent">
                    {t.landing.heroLine2}
                  </span>
                </h1>

                <p className="mt-6 max-w-xl text-base leading-relaxed text-[#a8a8b3]">
                  {t.landing.heroDesc}
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <Link
                    to="/register"
                    className="inline-flex items-center justify-center gap-2.5 h-11 px-5 rounded-xl bg-white text-[#09090b] hover:bg-[#eaeaf0] font-semibold text-sm transition-colors shadow-lg shadow-violet-950/30"
                  >
                    <GoogleMark size={17} />
                    <span>{t.landing.ctaPrimary}</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <a href="#windows-agent">
                    <Button variant="secondary" size="lg">
                      <Download className="h-4 w-4" />
                      {t.landing.ctaSecondary}
                    </Button>
                  </a>
                </div>
              </motion.div>

              {/* Right Product Showcase Frame */}
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.08, ease: "easeOut" }}
                className="lg:col-span-6"
              >
                <div className="relative rounded-2xl border border-white/[0.1] bg-[#0e0e13] shadow-2xl shadow-black/70 overflow-hidden">
                  {/* Window chrome */}
                  <div className="h-10 px-4 border-b border-white/[0.06] bg-[#121218] flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#2a2a36]" />
                      <span className="h-2.5 w-2.5 rounded-full bg-[#2a2a36]" />
                      <span className="h-2.5 w-2.5 rounded-full bg-[#2a2a36]" />
                    </div>
                    <span className="font-mono text-[11px] text-[#9a9aa6] truncate">
                      {t.landing.previewTitle}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      WebRTC
                    </span>
                  </div>

                  {/* Mocked visual viewport preview */}
                  <div className="p-5 space-y-4">
                    <div className="rounded-xl border border-white/[0.07] bg-gradient-to-br from-[#14141d] via-[#101017] to-[#0a0a0e] p-4">
                      <div className="flex items-center justify-between gap-2 mb-4">
                        <div className="flex items-center gap-2">
                          <BrandMark size={20} />
                          <div>
                            <p className="text-xs font-semibold text-[#f4f4f6]">WORKSTATION-01</p>
                            <p className="text-[11px] text-[#8b8b96]">
                              Windows 11 Pro · .NET 10 Agent
                            </p>
                          </div>
                        </div>
                        <span className="rounded-full border border-violet-500/30 bg-violet-500/12 px-2.5 py-0.5 text-[11px] font-medium text-violet-200">
                          {t.landing.previewLive}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {[
                          { label: t.landing.previewCpu, val: "14.2%", bar: 18 },
                          { label: t.landing.previewRam, val: "9.4 GB", bar: 42 },
                          { label: t.landing.previewDisk, val: "61% free", bar: 39 },
                          { label: t.landing.previewLatency, val: "12 ms", bar: 12 },
                        ].map((m) => (
                          <div
                            key={m.label}
                            className="rounded-lg bg-[#0b0b0f] border border-white/[0.06] p-2.5"
                          >
                            <p className="text-[10px] text-[#8b8b96]">{m.label}</p>
                            <p className="mt-1 font-mono text-sm font-semibold text-[#f4f4f6]">
                              {m.val}
                            </p>
                            <div className="mt-2 h-1 rounded-full bg-[#1e1e28] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-violet-500"
                                style={{ width: `${m.bar}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-[#8b8b96] px-1">
                      <span>DPAPI + PBKDF2 + TLS 1.3</span>
                      <span className="font-mono text-[#a78bfa]">60 FPS · VP8 / WebRTC</span>
                    </div>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 py-20 border-b border-white/[0.06]">
          <div className="max-w-xl mb-10">
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
              {t.landing.howTitle}
            </h2>
            <p className="mt-2.5 text-sm text-[#a1a1aa]">{t.landing.howSub}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {t.landing.steps.map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-white/[0.07] bg-gradient-to-b from-[#121218] to-[#0d0d11] p-6"
              >
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-violet-500/15 border border-violet-500/25 font-mono text-xs font-semibold text-violet-300">
                  {item.step}
                </span>
                <h3 className="mt-4 text-base font-semibold text-[#f4f4f6]">{item.title}</h3>
                <p className="mt-2 text-xs sm:text-sm leading-relaxed text-[#a1a1aa]">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Features Bento */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 py-20">
          <div className="max-w-xl mb-12">
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
              {t.landing.featuresTitle}
            </h2>
            <p className="mt-3 text-sm text-[#a1a1aa] leading-relaxed">{t.landing.featuresSub}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {t.landing.features.map((feat, idx) => {
              const Icon = FEATURE_ICONS[idx] ?? Monitor;
              return (
                <div
                  key={feat.title}
                  className="rounded-2xl border border-white/[0.07] bg-[#0e0e13] p-6 hover:border-violet-500/35 hover:bg-[#121219] transition-colors"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/12 border border-violet-500/25 text-violet-300">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="mt-4 text-sm font-semibold text-[#f4f4f6]">{feat.title}</h3>
                  <p className="mt-2 text-xs sm:text-sm leading-relaxed text-[#a1a1aa]">
                    {feat.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Windows Agent callout */}
        <section id="windows-agent" className="border-t border-white/[0.06] bg-[#0b0b0f]">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-16 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="max-w-xl">
              <p className="font-mono text-xs uppercase tracking-widest text-violet-400">
                {t.landing.agentEyebrow}
              </p>
              <h2 className="mt-2 text-2xl font-semibold">{t.landing.agentTitle}</h2>
              <p className="mt-2 text-sm text-[#a1a1aa] leading-relaxed">{t.landing.agentDesc}</p>
            </div>
            <Link to="/register">
              <Button variant="primary" size="lg">
                {t.landing.agentCta}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.06] py-8 safe-bottom bg-[#070709]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#94949f]">
          <div className="flex items-center gap-2">
            <BrandMark size={18} />
            <span>{t.landing.footerCopy}</span>
          </div>
          <div className="flex items-center gap-5">
            <LanguageSwitcher />
            <Link to="/login" className="hover:text-[#e4e4e7]">
              {t.nav.signIn}
            </Link>
            <Link to="/register" className="hover:text-[#e4e4e7]">
              {t.nav.getStarted}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
