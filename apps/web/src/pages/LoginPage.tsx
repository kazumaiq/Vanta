import React, { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "../lib/api.ts";
import { BrandMark, Button, Card, Input } from "../components/ui.tsx";

export default function LoginPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () => api.login({ email, password }),
    onSuccess: (data) => {
      qc.setQueryData(["me"], data);
      navigate("/dashboard", { replace: true });
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : "Unable to sign in");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    mutation.mutate();
  };

  return (
    <div className="min-h-dvh bg-[#09090b] flex flex-col items-center justify-center px-4 py-10 safe-top safe-bottom">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <BrandMark size={30} />
            <span className="text-base font-semibold tracking-[0.18em]">VANTA</span>
          </Link>
          <h1 className="mt-5 text-xl font-semibold">Sign in to your account</h1>
          <p className="mt-1.5 text-xs text-[#a1a1aa]">
            Access your paired Windows devices securely.
          </p>
        </div>

        <Card className="p-6">
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <Input
              label="Email"
              name="email"
              type="email"
              autoComplete="email"
              required
              placeholder="you@domain.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Input
              label="Password"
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
              className="w-full"
              disabled={mutation.isPending}
            >
              {mutation.isPending ? "Signing in…" : "Sign in"}
            </Button>
          </form>
        </Card>

        <p className="mt-5 text-center text-xs text-[#a1a1aa]">
          New to VANTA?{" "}
          <Link to="/register" className="text-violet-400 hover:text-violet-300 font-medium">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
