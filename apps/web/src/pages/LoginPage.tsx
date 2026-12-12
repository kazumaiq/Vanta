import React, { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { ApiError, api } from "../lib/api.ts";
import { useT } from "../lib/i18n.ts";
import { BrandMark, Button, GoogleMark, Input, LanguageSwitcher } from "../components/ui.tsx";

export default function LoginPage() {
  const { t } = useT();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const qc = useQueryClient();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const providersQuery = useQuery({
    queryKey: ["auth-providers"],
    queryFn: api.authProviders,
    staleTime: 60_000,
  });

  const oauthErrParam = searchParams.get("error");
  const oauthErrorMessage =
    oauthErrParam === "google_not_configured"
      ? t.auth.googleNotConfigured
      : oauthErrParam === "google_cancelled"
        ? t.auth.googleCancelled
        : oauthErrParam
          ? t.auth.googleFailed
          : null;

  const mutation = useMutation({
    mutationFn: () => api.login({ email, password }),
    onSuccess: (data) => {
      qc.setQueryData(["me"], data);
      navigate("/dashboard", { replace: true });
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : t.auth.googleFailed);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    mutation.mutate();
  };

  return (
    <div className="min-h-dvh bg-[#070709] grid grid-cols-1 lg:grid-cols-2">
      {/* Brand panel (desktop) */}
      <div className="hidden lg:flex flex-col justify-between p-12 border-r border-white/[0.06] vanta-auth-glow">
        <Link to="/" className="inline-flex items-center gap-2.5 w-fit">
          <BrandMark size={30} />
          <span className="text-sm font-semibold tracking-[0.22em]">VANTA</span>
        </Link>

        <div className="max-w-md space-y-6">
          <h2 className="text-3xl font-bold tracking-tight leading-tight text-[#f8f8fa]">
            {t.auth.brandHeroTitle}
          </h2>
          <p className="text-sm leading-relaxed text-[#a8a8b3]">{t.auth.brandHeroDesc}</p>
          <ul className="space-y-3 pt-2">
            {t.auth.brandPoints.map((pt) => (
              <li key={pt} className="flex items-start gap-2.5 text-sm text-[#d4d4dc]">
                <CheckCircle2 className="h-4 w-4 text-violet-400 shrink-0 mt-0.5" />
                <span>{pt}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-[#8b8b96]">{t.landing.footerCopy}</p>
      </div>

      {/* Form panel */}
      <div className="flex flex-col justify-between px-4 py-6 sm:px-8 safe-top safe-bottom">
        <div className="flex items-center justify-between">
          <Link to="/" className="lg:hidden inline-flex items-center gap-2">
            <BrandMark size={26} />
            <span className="text-xs font-semibold tracking-[0.2em]">VANTA</span>
          </Link>
          <div className="ml-auto">
            <LanguageSwitcher />
          </div>
        </div>

        <div className="mx-auto w-full max-w-md py-8">
          <div className="mb-7">
            <h1 className="text-2xl font-bold tracking-tight text-[#f8f8fa]">
              {t.auth.loginTitle}
            </h1>
            <p className="mt-1.5 text-sm text-[#a1a1aa]">{t.auth.loginSub}</p>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0f0f14] p-6 sm:p-7 shadow-2xl shadow-black/50 space-y-5">
            {/* Primary Google OAuth CTA */}
            <a
              href="/api/v1/auth/google"
              className="w-full h-11 px-4 rounded-xl bg-white text-[#09090b] hover:bg-[#ececf2] font-semibold text-sm inline-flex items-center justify-between transition-colors shadow-sm"
            >
              <span className="inline-flex items-center gap-2.5">
                <GoogleMark size={18} />
                <span>{t.auth.googlePrimary}</span>
              </span>
              <span className="rounded-md bg-violet-600/12 text-violet-700 px-2 py-0.5 text-[11px] font-semibold">
                {t.auth.googleRecommended}
              </span>
            </a>

            {providersQuery.data && !providersQuery.data.google && (
              <p className="text-[11px] leading-relaxed text-amber-300/90 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2">
                {t.auth.googleNotConfigured}
              </p>
            )}

            {oauthErrorMessage && (
              <div
                role="alert"
                className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-300"
              >
                {oauthErrorMessage}
              </div>
            )}

            {/* Divider */}
            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-white/[0.08]" />
              <span className="mx-3 shrink-0 text-xs text-[#8b8b96]">{t.auth.orEmail}</span>
              <div className="flex-grow border-t border-white/[0.08]" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <Input
                label={t.auth.email}
                name="email"
                type="email"
                autoComplete="email"
                required
                placeholder={t.auth.emailPlaceholder}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Input
                label={t.auth.password}
                name="password"
                type="password"
                autoComplete="current-password"
                required
                placeholder="••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-300"
                >
                  {error}
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="w-full"
                disabled={mutation.isPending}
              >
                {mutation.isPending ? t.auth.loginBusy : t.auth.loginBtn}
              </Button>
            </form>
          </div>

          <p className="mt-6 text-center text-sm text-[#a1a1aa]">
            {t.auth.noAccount}{" "}
            <Link to="/register" className="text-violet-400 hover:text-violet-300 font-medium">
              {t.auth.createLink}
            </Link>
          </p>
        </div>

        <div />
      </div>
    </div>
  );
}
