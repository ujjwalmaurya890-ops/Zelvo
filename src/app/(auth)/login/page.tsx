"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Lock, Mail, Phone, User } from "lucide-react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { GlassPanel } from "@/components/ui/liquid-glass";
import { isValidIndianMobile } from "@/lib/utils";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectParam = searchParams.get("redirect");
  const safeRedirect =
    redirectParam &&
    redirectParam.startsWith("/") &&
    !redirectParam.startsWith("//")
      ? redirectParam
      : "/";
  const callbackError = searchParams.get("error");

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(
    callbackError ? "Authentication link expired or invalid. Please sign in again." : null
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (mode === "register" && phone && !isValidIndianMobile(phone)) {
      setError("Please enter a valid 10-digit Indian mobile number.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      if (mode === "login") {
        const { error: authErr } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (authErr) throw authErr;
        router.push(safeRedirect);
        router.refresh();
      } else {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeRedirect)}`,
            data: {
              full_name: fullName,
              phone,
            },
          },
        });
        if (signUpErr) throw signUpErr;
        if (!data.session) {
          setNotice(
            "Check your email for a confirmation link to activate your ZELVO account."
          );
        } else {
          router.push(safeRedirect);
          router.refresh();
        }
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Authentication failed. Check Supabase config."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <GlassPanel
      radius="xl"
      className="relative z-10 w-full max-w-md p-6 sm:p-8 space-y-6"
    >
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Jaipur Map
        </Link>
        <span className="text-sm font-bold tracking-tight text-[#5795FF]">
          ZELVO
        </span>
      </div>

      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">
          {mode === "login" ? "Welcome back" : "Create your ZELVO account"}
        </h1>
        <p className="text-xs text-[var(--text-secondary)]">
          {mode === "login"
            ? "Sign in to order from verified Jaipur neighbourhoods."
            : "Join ZELVO for hyperlocal discovery, UPI checkout, and live tracking."}
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-400">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-[#64DDB2]/40 bg-[#64DDB2]/10 p-3 text-xs text-[#64DDB2]">
          {notice}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        {mode === "register" && (
          <>
            <label className="block space-y-1 text-xs">
              <span className="text-[var(--text-secondary)]">Full Name</span>
              <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)]/50 px-3 py-2.5">
                <User className="h-4 w-4 text-[#5795FF]" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="w-full bg-transparent text-sm focus:outline-none"
                />
              </div>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="text-[var(--text-secondary)]">
                Indian Mobile (+91)
              </span>
              <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)]/50 px-3 py-2.5">
                <Phone className="h-4 w-4 text-[#64DDB2]" />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9829012345"
                  className="w-full bg-transparent text-sm focus:outline-none"
                />
              </div>
            </label>
          </>
        )}

        <label className="block space-y-1 text-xs">
          <span className="text-[var(--text-secondary)]">Email</span>
          <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)]/50 px-3 py-2.5">
            <Mail className="h-4 w-4 text-[#5795FF]" />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.in"
              className="w-full bg-transparent text-sm focus:outline-none"
            />
          </div>
        </label>

        <label className="block space-y-1 text-xs">
          <span className="text-[var(--text-secondary)]">Password</span>
          <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)]/50 px-3 py-2.5">
            <Lock className="h-4 w-4 text-[#A99BFF]" />
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full bg-transparent text-sm focus:outline-none"
            />
          </div>
        </label>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-[#5795FF] py-2.5 text-sm font-semibold text-white hover:bg-[#4785EE] disabled:opacity-50 transition-colors"
        >
          {loading
            ? "Please wait..."
            : mode === "login"
              ? "Sign In"
              : "Create Account"}
        </button>
      </form>

      <div className="text-center text-xs text-[var(--text-secondary)]">
        {mode === "login" ? (
          <button
            type="button"
            onClick={() => setMode("register")}
            className="text-[#5795FF] hover:underline"
          >
            New to ZELVO? Create an account
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setMode("login")}
            className="text-[#5795FF] hover:underline"
          >
            Already have an account? Sign in
          </button>
        )}
      </div>
    </GlassPanel>
  );
}

export default function LoginPage() {
  return (
    <div className="relative flex min-h-screen items-center justify-center p-4">
      <div className="aurora-gradient pointer-events-none fixed inset-0" />
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
