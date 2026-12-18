import React from "react";
import { Link } from "react-router";
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Download,
  FileCode2,
  FolderLock,
  Lock,
  Monitor,
  Radio,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Wifi,
} from "lucide-react";
import { Globe } from "../components/Globe.tsx";
import { BrandMark, Button, GoogleMark, LanguageSwitcher } from "../components/ui.tsx";
import { useT } from "../lib/i18n.ts";

const FEATURE_ICONS = [Monitor, FolderLock, Cpu, ShieldCheck, Smartphone, Radio];

const MSI_DOWNLOAD_URL =
  "https://github.com/kazumaiq/Vanta/releases/download/v1.0.0/VANTA-Setup-1.0.0-x64.msi";
const EXE_DOWNLOAD_URL =
  "https://github.com/kazumaiq/Vanta/releases/download/v1.0.0/VANTA.exe";

export default function LandingPage() {
  const { t, locale } = useT();
  const ru = locale === "ru";

  const specs = ru
    ? [
        { k: "ТРАНСПОРТ", v: "WebRTC P2P + TURN" },
        { k: "ЗАДЕРЖКА", v: "8–18 мс в LAN / WAN" },
        { k: "ШИФРОВАНИЕ", v: "DTLS-SRTP + DPAPI" },
        { k: "ПЛАТФОРМА", v: "Windows 10 / 11 x64" },
        { k: "ТАРИФ", v: "Бесплатно · Без лимитов" },
      ]
    : [
        { k: "TRANSPORT", v: "WebRTC P2P + TURN" },
        { k: "LATENCY", v: "8–18 ms LAN / WAN" },
        { k: "ENCRYPTION", v: "DTLS-SRTP + DPAPI" },
        { k: "PLATFORM", v: "Windows 10 / 11 x64" },
        { k: "PRICING", v: "Free · No limits" },
      ];

  return (
    <div className="min-h-dvh bg-[#050507] text-[#f5f5f7] flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-40 safe-top bg-[#050507]/80 backdrop-blur-xl border-b border-white/[0.06]">
        <div className="mx-auto max-w-6xl h-16 px-4 sm:px-6 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 group">
            <BrandMark size={28} />
            <span className="text-sm font-semibold tracking-[0.22em] text-[#f5f5f7] group-hover:text-white transition-colors">
              VANTA
            </span>
          </Link>

          <nav
            aria-label="Landing navigation"
            className="hidden md:flex items-center gap-7 text-xs font-medium text-[#9a9aa6]"
          >
            <a href="#features" className="hover:text-white transition-colors">
              {ru ? "Возможности" : "Features"}
            </a>
            <a href="#how" className="hover:text-white transition-colors">
              {t.landing.howTitle}
            </a>
            <a href="#security" className="hover:text-white transition-colors">
              {ru ? "Безопасность" : "Security"}
            </a>
            <a href="#windows-agent" className="hover:text-white transition-colors">
              {ru ? "Скачать" : "Download"}
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <LanguageSwitcher />
            <Link
              to="/login"
              className="hidden sm:inline-flex px-3 py-2 text-xs sm:text-sm font-medium text-[#a1a1aa] hover:text-white transition-colors"
            >
              {t.nav.signIn}
            </Link>
            <Link to="/register">
              <Button variant="primary" size="sm" className="rounded-lg">
                {t.nav.getStarted}
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero with Interactive 3D Globe */}
        <section className="relative orbit-hero overflow-hidden border-b border-white/[0.06]">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 vanta-grid-overlay" />
          <div className="relative mx-auto max-w-6xl px-5 sm:px-6 grid lg:grid-cols-2 items-center pt-14 pb-10 lg:py-12 gap-6">
            <div className="relative z-10">
              <div className="inline-flex items-center gap-2 rounded-full bg-violet-500/10 border border-violet-400/25 px-3.5 py-1.5 text-xs font-medium text-violet-200 mb-6 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]">
                <ShieldCheck size={15} className="text-violet-300" />
                <span>{ru ? "Доступ с подтверждением" : "Access with your approval"}</span>
              </div>

              <h1>
                {ru ? "Ваш ПК." : "Your PC."}
                <br />
                <span>{ru ? "В любом месте." : "Anywhere."}</span>
              </h1>

              <p className="my-7 mx-auto lg:mx-0 max-w-md text-[#9d9da9] text-base sm:text-lg leading-relaxed">
                {ru
                  ? "Управляйте рабочим столом, открывайте файлы и следите за состоянием компьютера прямо из браузера."
                  : "Control your desktop, open files and monitor your computer directly from your browser."}
              </p>

              <div className="flex gap-3 flex-wrap justify-center lg:justify-start text-sm font-semibold">
                <Link
                  to="/register"
                  className="inline-flex items-center justify-center gap-2.5 rounded-xl bg-white text-[#09090b] hover:bg-[#ececf2] h-12 px-5 transition-all active:scale-[0.985] shadow-[0_1px_0_0_rgba(255,255,255,0.8)_inset,0_12px_32px_-8px_rgba(139,92,246,0.45)]"
                >
                  <GoogleMark size={17} />
                  <span>{ru ? "Начать бесплатно" : "Start for free"}</span>
                  <ArrowRight size={17} />
                </Link>
                <a href="#windows-agent">
                  <Button variant="secondary" size="lg" className="h-12 px-5">
                    <Download size={17} />
                    {t.landing.ctaSecondary}
                  </Button>
                </a>
              </div>

              <div className="mt-7 flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2 text-xs text-[#888894]">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  {ru ? "Без рекламы и подписок" : "Zero ads & subscriptions"}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-violet-300" />
                  {ru ? "P2P шифрование DTLS" : "DTLS P2P encryption"}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Smartphone className="h-3.5 w-3.5 text-[#a1a1aa]" />
                  iPhone · Android · Desktop
                </span>
              </div>
            </div>

            <Globe />
          </div>
        </section>

        {/* Architectural Spec Strip */}
        <section className="border-b border-white/[0.06] bg-[#07070b]">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {specs.map((s) => (
              <div key={s.k} className="space-y-0.5">
                <p className="font-mono text-[10px] tracking-[0.16em] text-[#7e7e8a]">{s.k}</p>
                <p className="text-xs sm:text-[13px] font-medium text-[#e4e4ec]">{s.v}</p>
              </div>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section
          id="how"
          className="mx-auto max-w-6xl px-4 sm:px-6 py-20 border-b border-white/[0.06]"
        >
          <div className="max-w-xl mb-10">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-violet-400 mb-2">
              {ru ? "АЛГОРИТМ ПОДКЛЮЧЕНИЯ" : "WORKFLOW"}
            </p>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.025em]">
              {t.landing.howTitle}
            </h2>
            <p className="mt-2.5 text-sm text-[#9a9aa6]">{t.landing.howSub}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {t.landing.steps.map((item) => (
              <div key={item.step} className="rounded-2xl vanta-surface-interactive p-6">
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/15 border border-violet-400/25 font-mono text-xs font-semibold text-violet-300">
                    {item.step}
                  </span>
                  <span className="h-px flex-1 ml-4 bg-gradient-to-r from-white/[0.08] to-transparent" />
                </div>
                <h3 className="mt-5 text-base font-semibold text-[#f5f5f7]">{item.title}</h3>
                <p className="mt-2 text-xs sm:text-sm leading-relaxed text-[#9a9aa6]">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Features Asymmetric Bento */}
        <section id="features" className="mx-auto max-w-6xl px-4 sm:px-6 py-20">
          <div className="max-w-xl mb-12">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-violet-400 mb-2">
              {ru ? "ВОЗМОЖНОСТИ" : "CAPABILITIES"}
            </p>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.025em]">
              {t.landing.featuresTitle}
            </h2>
            <p className="mt-3 text-sm text-[#9a9aa6] leading-relaxed">{t.landing.featuresSub}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {t.landing.features.map((feat, idx) => {
              const Icon = FEATURE_ICONS[idx] ?? Monitor;
              const isWide = idx === 0 || idx === 1;
              return (
                <div
                  key={feat.title}
                  className={`rounded-2xl vanta-surface-interactive p-6 flex flex-col justify-between gap-5 ${
                    isWide ? "lg:col-span-2" : ""
                  }`}
                >
                  <div>
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/12 border border-violet-400/25 text-violet-300">
                      <Icon className="h-4 w-4" />
                    </div>
                    <h3 className="mt-4 text-base font-semibold text-[#f5f5f7]">{feat.title}</h3>
                    <p className="mt-2 text-xs sm:text-sm leading-relaxed text-[#9a9aa6] max-w-xl">
                      {feat.desc}
                    </p>
                  </div>

                  {idx === 0 && (
                    <div className="rounded-xl border border-white/[0.06] bg-[#08080c] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
                      <span className="inline-flex items-center gap-2 text-emerald-300">
                        <Wifi className="h-3.5 w-3.5" />
                        DTLS-SRTP Direct P2P
                      </span>
                      <span className="text-[#9a9aa6]">VP8 · 16px Aligned · Auto Bitrate</span>
                      <span className="text-violet-300">60 FPS</span>
                    </div>
                  )}

                  {idx === 1 && (
                    <div className="rounded-xl border border-white/[0.06] bg-[#08080c] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-[#a1a1aa]">
                      <span className="inline-flex items-center gap-2 text-[#e4e4ec]">
                        <FileCode2 className="h-3.5 w-3.5 text-violet-300" />
                        C:\Users\Desktop\Projects
                      </span>
                      <span className="text-emerald-300">
                        {ru ? "Whitelist папок" : "Approved folders only"}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Security & Zero-Cross-Access Guarantee */}
        <section
          id="security"
          className="border-t border-white/[0.06] bg-gradient-to-b from-[#09090e] to-[#050507]"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-20 space-y-10">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 mb-4">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>
                  {ru
                    ? "Безопасность и полная изоляция устройств"
                    : "Security & Strict Account Isolation"}
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.025em]">
                {ru
                  ? "Как VANTA проверяет доступ к экрану"
                  : "How VANTA checks screen access"}
              </h2>
              <p className="mt-3 text-sm text-[#9a9aa6] leading-relaxed">
                {ru
                  ? "Каждый компьютер привязан исключительно к вашему аккаунту и проверяется сразу на трёх уровнях: в базе данных, на WebSocket-сигналинге и внутри самого Windows-агента."
                  : "Every Windows PC is bound exclusively to your account and verified across three layers: database ownership, WebSocket signaling, and inside the Windows Agent itself."}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {(ru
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
                  className="rounded-2xl border border-emerald-500/15 bg-[#0b0b10] p-5 shadow-[inset_0_1px_0_0_rgba(52,211,153,0.06)]"
                >
                  <ShieldCheck className="h-4 w-4 text-emerald-400 mb-3" />
                  <h3 className="text-sm font-semibold text-[#f5f5f7]">{item.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#9a9aa6]">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Windows Agent Download + Easy Guide */}
        <section id="windows-agent" className="border-t border-white/[0.06] bg-[#07070b]">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-20 space-y-10">
            <div className="rounded-2xl vanta-surface p-6 sm:p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
              <div className="max-w-xl">
                <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-violet-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{t.landing.agentEyebrow} · v1.0.0</span>
                </div>
                <h2 className="mt-2.5 text-2xl sm:text-3xl font-semibold tracking-[-0.025em]">
                  {t.landing.agentTitle}
                </h2>
                <p className="mt-2.5 text-sm text-[#9a9aa6] leading-relaxed">
                  {t.landing.agentDesc}
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <a href={MSI_DOWNLOAD_URL} target="_blank" rel="noreferrer">
                  <Button variant="primary" size="lg">
                    <Download className="h-4 w-4" />
                    {ru ? "Скачать установщик (.msi)" : "Download Installer (.msi)"}
                  </Button>
                </a>
                <a href={EXE_DOWNLOAD_URL} target="_blank" rel="noreferrer">
                  <Button variant="secondary" size="lg">
                    <Download className="h-4 w-4" />
                    {ru ? "Портативный VANTA.exe" : "Portable VANTA.exe"}
                  </Button>
                </a>
              </div>
            </div>

            {/* Easy step-by-step guide */}
            <div className="rounded-2xl vanta-surface p-6 sm:p-8">
              <h3 className="text-base font-semibold text-[#f5f5f7] mb-6">
                {ru ? "Как подключить и пользоваться за 2 минуты" : "Quick Start Guide (2 minutes)"}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 text-xs sm:text-sm">
                {(ru
                  ? [
                      {
                        n: "01",
                        t: "Создайте аккаунт",
                        d: "Зарегистрируйтесь на сайте и нажмите «Подключить ПК» — появится одноразовый 8-символьный код.",
                      },
                      {
                        n: "02",
                        t: "Запустите VANTA на ПК",
                        d: "Установите VANTA-Setup-1.0.0-x64.msi (права админа не нужны) или откройте VANTA.exe и вставьте код.",
                      },
                      {
                        n: "03",
                        t: "Включите нужные права",
                        d: "Во вкладке «Права доступа и папки» включите экран, файлы, автозапуск и при желании «Доверенный доступ» + Keep Awake.",
                      },
                      {
                        n: "04",
                        t: "Управляйте с телефона",
                        d: "Откройте сайт на iPhone/Android → «Экран» → «На весь экран». 1 палец — курсор, 2 пальца — скролл и ПКМ.",
                      },
                    ]
                  : [
                      {
                        n: "01",
                        t: "Create an account",
                        d: "Sign up on this site and click Pair Device to generate a single-use 8-character code.",
                      },
                      {
                        n: "02",
                        t: "Launch VANTA on Windows",
                        d: "Install VANTA-Setup-1.0.0-x64.msi (no admin needed) or run VANTA.exe and paste the code.",
                      },
                      {
                        n: "03",
                        t: "Enable permissions",
                        d: "Toggle Remote Desktop, Files, Autostart, and optionally Unattended Access + Keep Awake inside VANTA.",
                      },
                      {
                        n: "04",
                        t: "Control from anywhere",
                        d: "Open VANTA on iPhone/Android → Desktop → Fullscreen. 1 finger moves cursor, 2 fingers scroll & right-click.",
                      },
                    ]
                ).map((s) => (
                  <div key={s.n} className="space-y-2">
                    <span className="inline-flex h-6 px-2 items-center justify-center rounded-md bg-violet-500/15 border border-violet-400/30 font-mono text-[11px] font-semibold text-violet-300">
                      {s.n}
                    </span>
                    <p className="font-semibold text-[#f5f5f7]">{s.t}</p>
                    <p className="text-xs leading-relaxed text-[#9a9aa6]">{s.d}</p>
                  </div>
                ))}
              </div>
              <p className="mt-6 pt-4 border-t border-white/[0.06] text-xs text-[#7e7e8a]">
                {ru
                  ? "Все релизы и контрольные суммы SHA-256 доступны на "
                  : "All releases and SHA-256 checksums are published on "}
                <a
                  href="https://github.com/kazumaiq/Vanta/releases"
                  target="_blank"
                  rel="noreferrer"
                  className="text-violet-300 hover:text-violet-200 underline underline-offset-4"
                >
                  GitHub Releases
                </a>
                .
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.06] py-8 safe-bottom bg-[#050507]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#888894]">
          <div className="flex items-center gap-2.5">
            <BrandMark size={18} />
            <span>{t.landing.footerCopy}</span>
          </div>
          <div className="flex items-center gap-5">
            <LanguageSwitcher />
            <Link to="/login" className="hover:text-white transition-colors">
              {t.nav.signIn}
            </Link>
            <Link to="/register" className="hover:text-white transition-colors">
              {t.nav.getStarted}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
