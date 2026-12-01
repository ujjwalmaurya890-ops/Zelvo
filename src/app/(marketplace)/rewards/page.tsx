import Link from "next/link";
import { ArrowLeft, Award, Sparkles } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { GlassPanel } from "@/components/ui/liquid-glass";

export default async function RewardsPage() {
  let points = 0;
  let ledger: Array<{
    id: string;
    points_delta: number;
    source_type: string;
    description: string;
    created_at: string;
  }> = [];

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const [{ data: profile }, { data: rows }] = await Promise.all([
        supabase
          .from("profiles")
          .select("loyalty_points")
          .eq("user_id", user.id)
          .maybeSingle(),
        supabase
          .from("reward_ledger")
          .select("id, points_delta, source_type, description, created_at")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(20),
      ]);
      points = profile?.loyalty_points ?? 0;
      ledger = rows ?? [];
    }
  } catch {
    // Offline fallback
  }

  const tier = points >= 2000 ? "Aurora" : points >= 500 ? "Gold" : "Silver";
  const nextTierTarget = points >= 2000 ? 2000 : points >= 500 ? 2000 : 500;
  const nextTierName = points >= 2000 ? "Aurora Max" : points >= 500 ? "Aurora" : "Gold";
  const progressPct = Math.min(100, Math.round((points / nextTierTarget) * 100));

  return (
    <div className="relative min-h-screen px-4 py-8 sm:px-6">
      <div className="aurora-gradient pointer-events-none fixed inset-0" />
      <div className="relative z-10 mx-auto max-w-3xl space-y-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to ZELVO
        </Link>

        <GlassPanel radius="xl" className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent-tertiary)]/15 text-[var(--accent-tertiary)]">
                <Award className="h-6 w-6" />
              </div>
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-bold">
                  ZELVO Rewards
                </h1>
                <p className="text-xs text-[var(--text-secondary)]">
                  Membership Tier:{" "}
                  <strong className="text-[var(--accent-secondary)]">
                    {tier}
                  </strong>
                </p>
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/10 px-4 py-2 text-right">
              <p className="text-[11px] text-[var(--text-secondary)]">
                Available Points
              </p>
              <p className="font-mono-tabular text-xl font-bold text-[var(--accent-primary)]">
                {points}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>Progress to {nextTierName}</span>
              <span className="font-mono-tabular">
                {points} / {nextTierTarget} pts
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#5795FF] via-[#A99BFF] to-[#64DDB2] transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <h2 className="font-display text-sm font-semibold flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-[var(--accent-secondary)]" />
              Auditable Reward Ledger
            </h2>
            {ledger.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">
                Complete orders on ZELVO to earn server-verified loyalty points.
              </p>
            ) : (
              ledger.map((row) => (
                <div
                  key={row.id}
                  className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3 text-xs"
                >
                  <div>
                    <p className="font-medium">{row.description}</p>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      {new Date(row.created_at).toLocaleDateString("en-IN")}
                    </p>
                  </div>
                  <span className="font-mono-tabular font-bold text-[var(--accent-secondary)]">
                    +{row.points_delta} pts
                  </span>
                </div>
              ))
            )}
          </div>
        </GlassPanel>
      </div>
    </div>
  );
}
