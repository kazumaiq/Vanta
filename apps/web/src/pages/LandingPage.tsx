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

        {/* Security & Zero-Cross-Access Guarantee */}
        <section
          id="security"
          className="border-t border-white/[0.06] bg-gradient-to-b from-[#0b0b10] to-[#070709]"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-20">
            <div className="max-w-2xl mb-12">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 mb-4">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>
                  {t.landing.heroLine1.includes("УДАЛ")
                    ? "Безопасность и полная изоляция устройств"
                    : "Security & Strict Account Isolation"}
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
                {t.landing.heroLine1.includes("УДАЛ")
                  ? "К вашему экрану не сможет попасть никто, кроме вас"
                  : "Nobody can ever access your screen except you"}
              </h2>
              <p className="mt-3 text-sm text-[#a1a1aa] leading-relaxed">
                {t.landing.heroLine1.includes("УДАЛ")
                  ? "Каждый компьютер привязан исключительно к вашему аккаунту и проверяется сразу на трёх уровнях: в базе данных, на WebSocket-сигналинге и внутри самого Windows-агента."
                  : "Every Windows PC is bound exclusively to your account and verified across three layers: database ownership, WebSocket signaling, and inside the Windows Agent itself."}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {(t.landing.heroLine1.includes("УДАЛ")
                ? [
                    {
                      title: "Тройная проверка владельца",
                      desc: "Другой пользователь физически не видит ваш ПК, не может запросить сессию и не пройдёт проверку внутри агента.",
                    },
                    {
                      title: "Сквозное шифрование WebRTC",
                      desc: "Видео рабочего стола передаётся напрямую P2P по DTLS-SRTP и никогда не записывается на серверы.",
                    },
                    {
                      title: "Ключи в Windows DPAPI",
                      desc: "Токен устройства хранится в зашифрованном виде на ПК и мгновенно аннулируется при нажатии «Отвязать».",
                    },
                    {
                      title: "Полная прозрачность",
                      desc: "Все права выключены по умолчанию, при каждом подключении виден баннер сессии и пишется журнал аудита.",
                    },
                  ]
                : [
                    {
                      title: "Triple Ownership Verification",
                      desc: "Other users cannot see your PC, request sessions, or pass owner verification inside the Windows Agent.",
                    },
                    {
                      title: "End-to-End WebRTC Encryption",
                      desc: "Desktop video streams directly P2P over DTLS-SRTP and is never recorded or stored on servers.",
                    },
                    {
                      title: "Windows DPAPI Credentials",
                      desc: "Device tokens are encrypted locally via DPAPI and immediately revoked when you unpair a PC.",
                    },
                    {
                      title: "Complete Visibility",
                      desc: "Remote features default to off, an always-on-top session banner is shown, and every login is audited.",
                    },
                  ]
              ).map((item) => (
                <div
                  key={item.title}
                  className="rounded-2xl border border-emerald-500/15 bg-[#0e0e14] p-5"
                >
                  <ShieldCheck className="h-4 w-4 text-emerald-400 mb-3" />
                  <h3 className="text-sm font-semibold text-[#f4f4f6]">{item.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#a1a1aa]">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Windows Agent Download + Easy Guide */}
        <section id="windows-agent" className="border-t border-white/[0.06] bg-[#0b0b0f]">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-20 space-y-10">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
              <div className="max-w-xl">
                <p className="font-mono text-xs uppercase tracking-widest text-violet-400">
                  {t.landing.agentEyebrow}
                </p>
                <h2 className="mt-2 text-2xl sm:text-3xl font-semibold">{t.landing.agentTitle}</h2>
                <p className="mt-2.5 text-sm text-[#a1a1aa] leading-relaxed">
                  {t.landing.agentDesc}
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <a
                  href="https://github.com/kazumaiq/Vanta/releases/latest/download/VANTA-Setup-1.0.0-x64.msi"
                  target="_blank"
                  rel="noreferrer"
                >
                  <Button variant="primary" size="lg">
                    <Download className="h-4 w-4" />
                    {t.landing.heroLine1.includes("УДАЛ")
                      ? "Скачать установщик (.msi)"
                      : "Download Installer (.msi)"}
                  </Button>
                </a>
                <a
                  href="https://github.com/kazumaiq/Vanta/releases/latest/download/VANTA.exe"
                  target="_blank"
                  rel="noreferrer"
                >
                  <Button variant="secondary" size="lg">
                    <Download className="h-4 w-4" />
                    {t.landing.heroLine1.includes("УДАЛ")
                      ? "Скачать портативный VANTA.exe"
                      : "Download Portable VANTA.exe"}
                  </Button>
                </a>
              </div>
            </div>

            {/* Easy step-by-step guide */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#101016] p-6 sm:p-8">
              <h3 className="text-base font-semibold text-[#f4f4f6] mb-5">
                {t.landing.heroLine1.includes("УДАЛ")
                  ? "Как подключить и пользоваться за 2 минуты"
                  : "Quick Start Guide (2 minutes)"}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 text-xs sm:text-sm">
                {(t.landing.heroLine1.includes("УДАЛ")
                  ? [
                      {
                        n: "1",
                        t: "Создайте аккаунт",
                        d: "Зарегистрируйтесь на сайте и нажмите «Подключить ПК» — появится одноразовый 8-символьный код.",
                      },
                      {
                        n: "2",
                        t: "Запустите VANTA на ПК",
                        d: "Установите VANTA-Setup-1.0.0-x64.msi (права админа не нужны) или откройте VANTA.exe и вставьте код.",
                      },
                      {
                        n: "3",
                        t: "Включите нужные права",
                        d: "Во вкладке «Права доступа и папки» включите экран, файлы, автозапуск и при желании «Доверенный доступ» + Keep Awake.",
                      },
                      {
                        n: "4",
                        t: "Управляйте с телефона",
                        d: "Откройте сайт на iPhone/Android → «Экран» → «На весь экран». 1 палец — курсор, 2 пальца — скролл и ПКМ.",
                      },
                    ]
                  : [
                      {
                        n: "1",
                        t: "Create an account",
                        d: "Sign up on this site and click Pair Device to generate a single-use 8-character code.",
                      },
                      {
                        n: "2",
                        t: "Launch VANTA on Windows",
                        d: "Install VANTA-Setup-1.0.0-x64.msi (no admin needed) or run VANTA.exe and paste the code.",
                      },
                      {
                        n: "3",
                        t: "Enable permissions",
                        d: "Toggle Remote Desktop, Files, Autostart, and optionally Unattended Access + Keep Awake inside VANTA.",
                      },
                      {
                        n: "4",
                        t: "Control from anywhere",
                        d: "Open VANTA on iPhone/Android → Desktop → Fullscreen. 1 finger moves cursor, 2 fingers scroll & right-click.",
                      },
                    ]
                ).map((s) => (
                  <div key={s.n} className="space-y-1.5">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-violet-500/15 border border-violet-500/30 font-mono text-xs font-semibold text-violet-300">
                      {s.n}
                    </span>
                    <p className="font-semibold text-[#f4f4f6]">{s.t}</p>
                    <p className="text-xs leading-relaxed text-[#a1a1aa]">{s.d}</p>
                  </div>
                ))}
              </div>
              <p className="mt-5 pt-4 border-t border-white/[0.06] text-xs text-[#8b8b96]">
                {t.landing.heroLine1.includes("УДАЛ")
                  ? "Все релизы и контрольные суммы SHA-256 доступны на "
                  : "All releases and SHA-256 checksums are published on "}
                <a
                  href="https://github.com/kazumaiq/Vanta/releases"
                  target="_blank"
                  rel="noreferrer"
                  className="text-violet-400 hover:text-violet-300 underline"
                >
                  GitHub Releases
                </a>
                .
              </p>
            </div>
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
