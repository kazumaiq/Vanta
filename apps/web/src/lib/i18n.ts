import { create } from "zustand";

export type Locale = "ru" | "en";

const STORAGE_KEY = "vanta_locale";

function getInitialLocale(): Locale {
  if (typeof window === "undefined") return "ru";
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "ru" || saved === "en") return saved;
  } catch {
    // Ignore storage access errors.
  }
  return "ru";
}

interface LocaleState {
  locale: Locale;
  setLocale: (locale: Locale) => void;
}

export const useLocaleStore = create<LocaleState>((set) => ({
  locale: getInitialLocale(),
  setLocale: (locale) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, locale);
      document.documentElement.lang = locale;
    } catch {
      // Ignore.
    }
    set({ locale });
  },
}));

const translations = {
  ru: {
    brandTagline: "Удалённый доступ. Без границ.",
    nav: {
      devices: "Устройства",
      history: "История",
      security: "Безопасность",
      account: "Аккаунт",
      signIn: "Войти",
      getStarted: "Начать бесплатно",
      signOut: "Выйти",
      pairDevice: "Подключить ПК",
      pairShort: "Привязать",
      live: "Онлайн",
      syncing: "Синхр.",
      loadingWorkspace: "Загрузка рабочей области…",
    },
    landing: {
      badge: "Бесплатно для Windows 10 и 11 · На базе Cloudflare",
      heroLine1: "УДАЛЁННЫЙ ДОСТУП.",
      heroLine2: "БЕЗ ГРАНИЦ.",
      heroDesc:
        "Подключите свои компьютеры и ноутбуки на Windows к личному защищённому пространству и управляйте ими с iPhone, Android или любого браузера — с явным подтверждением каждой сессии.",
      ctaPrimary: "Войти через Google / Почту",
      ctaSecondary: "Агент для Windows",
      previewTitle: "VANTA Control Plane · WORKSTATION-01",
      previewLive: "Прямое соединение WebRTC",
      previewCpu: "Процессор",
      previewRam: "Память",
      previewDisk: "Диск C:",
      previewLatency: "Задержка",
      howTitle: "Три шага до полного контроля",
      howSub: "Без проброса портов, без постоянных серверов и без скрытого доступа.",
      steps: [
        {
          step: "01",
          title: "Установите Windows-агент",
          body: "Автономное приложение .NET 10 WPF (VANTA.exe / MSI). Работает в вашей пользовательской сессии — никогда не скрывается в фоне.",
        },
        {
          step: "02",
          title: "Привяжите одноразовым кодом",
          body: "8-символьный код действует 10 минут. Агент получает отзывный ключ и шифрует его через Windows DPAPI.",
        },
        {
          step: "03",
          title: "Управляйте с любого устройства",
          body: "Живая телеметрия, файловый менеджер по одобренным папкам и WebRTC-экран с адаптивным качеством.",
        },
      ],
      featuresTitle: "Создано для скорости, точности и безопасности",
      featuresSub:
        "Каждая часть платформы спроектирована вокруг прозрачных прав доступа, реальной телеметрии и минимальных задержек.",
      features: [
        {
          title: "Прямой WebRTC рабочий стол",
          desc: "Пиринговая передача видео со STUN/TURN, адаптивным битрейтом и оверлеем RTT, FPS и потерь пакетов.",
        },
        {
          title: "Изолированный файловый менеджер",
          desc: "Загрузка, скачивание, переименование и удаление только в папках, явно одобренных на вашем ПК.",
        },
        {
          title: "Реальная телеметрия железа",
          desc: "Живые данные CPU, RAM, дисков, аптайма и сети напрямую через Win32 API по WebSocket.",
        },
        {
          title: "Явное согласие владельца",
          desc: "Удалённый доступ выключен по умолчанию. Каждая входящая сессия требует нажатия «Разрешить» на ПК.",
        },
        {
          title: "Удобно на iPhone и Android",
          desc: "Адаптивный тёмный интерфейс с поддержкой safe-area, сенсорным управлением и экранным вводом.",
        },
        {
          title: "Инфраструктура Cloudflare",
          desc: "Workers, Durable Objects, D1 и приватный R2 — мгновенный отклик по всему миру без аренды серверов.",
        },
      ],
      agentEyebrow: "Windows 10 / 11 · 64-bit",
      agentTitle: "Нативный агент VANTA для Windows",
      agentDesc:
        "Устанавливается без прав администратора через MSI-установщик или запускается одним файлом VANTA.exe. Отдельная установка .NET не требуется.",
      agentCta: "Открыть панель управления",
      footerCopy: "VANTA — Удалённый доступ. Без границ.",
    },
    auth: {
      brandHeroTitle: "Контроль над вашими Windows ПК из любой точки мира",
      brandHeroDesc:
        "Мгновенный доступ с iPhone, Android и десктопа. Зашифрованные токены DPAPI, прямое видео WebRTC и никаких скрытых фоновых служб.",
      brandPoints: [
        "Быстрый вход в один клик через Google или по почте",
        "Живой мониторинг CPU, памяти, дисков и сети",
        "Явное подтверждение каждой удалённой сессии на ПК",
      ],
      loginTitle: "Вход в VANTA",
      loginSub: "Выберите удобный способ входа в личный кабинет.",
      registerTitle: "Создать аккаунт VANTA",
      registerSub: "Бесплатный доступ ко всем вашим компьютерам на Windows.",
      googlePrimary: "Продолжить через Google",
      googleRecommended: "Рекомендуем",
      orEmail: "или по электронной почте",
      fullName: "Имя",
      fullNamePlaceholder: "Алексей Смирнов",
      email: "Электронная почта",
      emailPlaceholder: "you@domain.com",
      password: "Пароль",
      passwordPlaceholder: "Минимум 10 символов",
      passwordHint: "Минимум 10 символов, буквы и цифры.",
      loginBtn: "Войти по почте",
      loginBusy: "Выполняется вход…",
      registerBtn: "Создать аккаунт по почте",
      registerBusy: "Создание аккаунта…",
      noAccount: "Ещё нет аккаунта?",
      createLink: "Зарегистрироваться",
      hasAccount: "Уже есть аккаунт?",
      signInLink: "Войти",
      googleNotConfigured:
        "Вход через Google ещё не активирован на сервере: добавьте GOOGLE_CLIENT_ID и GOOGLE_CLIENT_SECRET в Cloudflare Secrets.",
      googleCancelled: "Вход через Google был отменён.",
      googleFailed: "Не удалось завершить авторизацию через Google. Попробуйте ещё раз.",
    },
    dashboard: {
      title: "Устройства",
      emptyHint: "Подключите компьютер на Windows 10 или 11, чтобы начать.",
      onlineSummary: (online: number, total: number) => `${online} из ${total} в сети`,
      refresh: "Обновить",
      pairDevice: "Подключить ПК",
      emptyTitle: "Пока нет привязанных устройств",
      emptyDesc:
        "Установите VANTA Windows Agent на свой компьютер и введите одноразовый код привязки.",
      generateCode: "Создать код привязки",
      online: "В сети",
      offline: "Не в сети",
      cpu: "Процессор",
      memory: "Память",
      storage: "Диски",
      waitingHeartbeat: "Ожидание первого сигнала от Windows-агента…",
      seen: "Был в сети",
      desktop: "Экран",
      pairModalTitle: "Привязка Windows-устройства",
      pairModalDesc: "Введите этот одноразовый код в VANTA Windows Agent. Действует 10 минут.",
      generatingCode: "Генерация криптографического кода…",
      serverUrl: "Адрес сервера",
      copyCode: "Скопировать код",
      copied: "Скопировано",
      newCode: "Новый код",
    },
    common: {
      back: "Назад",
      cancel: "Отмена",
      save: "Сохранить",
      delete: "Удалить",
      rename: "Переименовать",
      unpair: "Отвязать",
      loading: "Загрузка…",
    },
  },
  en: {
    brandTagline: "Remote Access. Without Limits.",
    nav: {
      devices: "Devices",
      history: "History",
      security: "Security",
      account: "Account",
      signIn: "Sign in",
      getStarted: "Get Started",
      signOut: "Sign out",
      pairDevice: "Pair Device",
      pairShort: "Pair",
      live: "Live",
      syncing: "Syncing",
      loadingWorkspace: "Loading workspace…",
    },
    landing: {
      badge: "Free for Windows 10 & 11 · Cloudflare-native",
      heroLine1: "REMOTE ACCESS.",
      heroLine2: "WITHOUT LIMITS.",
      heroDesc:
        "Connect your Windows desktops and laptops to a private control plane and access them securely from iPhone, Android, or any desktop browser — with explicit owner consent on every session.",
      ctaPrimary: "Continue with Google / Email",
      ctaSecondary: "Windows Agent",
      previewTitle: "VANTA Control Plane · WORKSTATION-01",
      previewLive: "Direct WebRTC Stream",
      previewCpu: "CPU",
      previewRam: "Memory",
      previewDisk: "Disk C:",
      previewLatency: "Latency",
      howTitle: "Three steps to full control",
      howSub: "No port forwarding, no always-on backend servers, and no silent background access.",
      steps: [
        {
          step: "01",
          title: "Install Windows Agent",
          body: "Self-contained .NET 10 WPF app (VANTA.exe / MSI). Runs visibly in your user session — never Session 0.",
        },
        {
          step: "02",
          title: "Pair with Single-Use Code",
          body: "8-character code expires in 10 minutes. Issues a revocable credential encrypted with Windows DPAPI.",
        },
        {
          step: "03",
          title: "Monitor & Connect Anywhere",
          body: "Live hardware metrics, approved-folder file manager, and adaptive WebRTC remote desktop.",
        },
      ],
      featuresTitle: "Engineered for speed, clarity, and security",
      featuresSub:
        "Every component is built around verifiable permission boundaries, real telemetry, and low-latency transport.",
      features: [
        {
          title: "Direct WebRTC Remote Desktop",
          desc: "Peer-to-peer media with STUN/TURN fallback, adaptive bitrate, and live RTT, FPS, and jitter telemetry.",
        },
        {
          title: "Scoped File Manager",
          desc: "Upload, download, rename, and organize only inside folders explicitly approved on your Windows PC.",
        },
        {
          title: "Real Hardware Telemetry",
          desc: "Live CPU, RAM, disk, uptime, and network metrics collected natively via Win32 APIs over WebSocket.",
        },
        {
          title: "Explicit Owner Consent",
          desc: "Remote access defaults to off. Every incoming session prompts for visible approval on the PC.",
        },
        {
          title: "Built for iPhone & Android",
          desc: "Responsive dark interface with safe-area support, touch pointer controls, and virtual keyboard input.",
        },
        {
          title: "Cloudflare Edge Control Plane",
          desc: "Workers, Durable Objects, D1, and private R2 transfers — instant global control with zero server upkeep.",
        },
      ],
      agentEyebrow: "Windows 10 / 11 · 64-bit",
      agentTitle: "Native VANTA Agent for Windows",
      agentDesc:
        "Per-user MSI installer (no admin required) or standalone VANTA.exe executable. No separate .NET runtime needed.",
      agentCta: "Open Dashboard",
      footerCopy: "VANTA — Remote Access. Without Limits.",
    },
    auth: {
      brandHeroTitle: "Command your Windows PCs from anywhere",
      brandHeroDesc:
        "Instant access from iPhone, Android, and desktop browsers. DPAPI-encrypted device keys, direct WebRTC video, and zero hidden services.",
      brandPoints: [
        "One-click sign in with Google or email & password",
        "Live CPU, memory, disk, and network monitoring",
        "Explicit approval prompt for every remote session",
      ],
      loginTitle: "Sign in to VANTA",
      loginSub: "Choose how you want to sign in to your workspace.",
      registerTitle: "Create your VANTA account",
      registerSub: "Free remote access for all your personal Windows devices.",
      googlePrimary: "Continue with Google",
      googleRecommended: "Fastest",
      orEmail: "or continue with email",
      fullName: "Full name",
      fullNamePlaceholder: "Alex Mercer",
      email: "Email",
      emailPlaceholder: "you@domain.com",
      password: "Password",
      passwordPlaceholder: "At least 10 characters",
      passwordHint: "Minimum 10 characters with letters and numbers.",
      loginBtn: "Sign in with email",
      loginBusy: "Signing in…",
      registerBtn: "Create account with email",
      registerBusy: "Creating account…",
      noAccount: "New to VANTA?",
      createLink: "Create an account",
      hasAccount: "Already have an account?",
      signInLink: "Sign in",
      googleNotConfigured:
        "Google Sign-In is not configured on this server yet: add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to Cloudflare Secrets.",
      googleCancelled: "Google Sign-In was cancelled.",
      googleFailed: "Google Sign-In could not be completed. Please try again.",
    },
    dashboard: {
      title: "Devices",
      emptyHint: "Pair a Windows 10 or 11 machine to get started.",
      onlineSummary: (online: number, total: number) =>
        `${online} of ${total} ${total === 1 ? "device" : "devices"} online`,
      refresh: "Refresh",
      pairDevice: "Pair Device",
      emptyTitle: "No Windows devices paired yet",
      emptyDesc:
        "Install the VANTA Windows Agent on your computer and enter a single-use pairing code to link it.",
      generateCode: "Generate Pairing Code",
      online: "Online",
      offline: "Offline",
      cpu: "CPU",
      memory: "Memory",
      storage: "Storage",
      waitingHeartbeat: "Waiting for first heartbeat from the Windows Agent…",
      seen: "Seen",
      desktop: "Desktop",
      pairModalTitle: "Pair a Windows Device",
      pairModalDesc:
        "Enter this single-use code in the VANTA Windows Agent. Expires in 10 minutes.",
      generatingCode: "Generating cryptographic code…",
      serverUrl: "Server URL",
      copyCode: "Copy code",
      copied: "Copied",
      newCode: "New code",
    },
    common: {
      back: "Back",
      cancel: "Cancel",
      save: "Save",
      delete: "Delete",
      rename: "Rename",
      unpair: "Unpair",
      loading: "Loading…",
    },
  },
} as const;

export function useT() {
  const locale = useLocaleStore((s) => s.locale);
  const setLocale = useLocaleStore((s) => s.setLocale);
  return { locale, setLocale, t: translations[locale] };
}
