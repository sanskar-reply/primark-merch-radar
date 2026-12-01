"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { backfillSingleTrend, fetchTrend } from "@/lib/api";
import type { Trend } from "@/lib/types";
import TrendDetail from "@/components/TrendDetail";
import DesignPanel from "@/components/DesignPanel";
import ProvenanceBadge from "@/components/ProvenanceBadge";
import ThemeToggle from "@/components/ThemeToggle";
import styles from "./page.module.scss";

function cleanSummary(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed?.summary === "string") return parsed.summary.trim();
    } catch {
      // ignore
    }
  }
  return trimmed;
}

export default function TrendPageClient({ id }: { id: string }) {
  const [backfilling, setBackfilling] = useState(false);
  const { data: trend, error, isLoading, mutate } = useSWR<Trend>(
    `trend-${id}`,
    () => fetchTrend(id),
    { revalidateOnFocus: false }
  );

  const handleSingleBackfill = async () => {
    if (backfilling) return;
    setBackfilling(true);
    try {
      const updated = await backfillSingleTrend(id);
      mutate(updated, { revalidate: false });
    } finally {
      setBackfilling(false);
    }
  };

  return (
    <div className={styles.page}>
      <header className={styles.header} style={{ justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Link href="/" className={styles.back} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span className="material-symbols-rounded" style={{ fontSize: 18 }}>arrow_back</span>
            Dashboard
          </Link>
          {trend && (
            <span className={styles.breadcrumb}>{trend.name}</span>
          )}
        </div>
        <ThemeToggle />
      </header>

      <main className={styles.main}>
        {isLoading && (
          <div className={styles.loadingWrap}>
            <div className={`${styles.skeletonTitle} skeleton`} />
            <div className={`${styles.skeletonBody} skeleton`} />
            <div className={`${styles.skeletonChart} skeleton`} />
          </div>
        )}

        {error && (
          <div className={styles.errorState}>
            <div>Trend not found.</div>
            <Link href="/">← Back to dashboard</Link>
          </div>
        )}

        {trend && (
          <>
            {/* Hero name + summary */}
            <div className={styles.trendHero}>
              <div className={styles.trendHeroMeta}>
                {trend.recommendation === "BUY" && (
                  <span className={styles.buyPill}>BUY</span>
                )}
                {trend.recommendation === "WATCH" && (
                  <span className={styles.watchPill}>WATCH</span>
                )}
                {trend.cluster && (
                  <span className={styles.clusterPill}>{trend.cluster}</span>
                )}
              </div>
              <h1 className={styles.trendName}>{trend.name}</h1>
              {cleanSummary(trend.summary) && (
                <p className={styles.trendSummary}>{cleanSummary(trend.summary)}</p>
              )}
            </div>

            {/* For REMOVE/Fading trends, show Evidence first; otherwise Design Studio above the fold */}
            {trend.recommendation === "REMOVE" ? (
              <>
                <div className={styles.dataSection}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
                    <div className={styles.dataSectionLabel} style={{ marginBottom: 0 }}>Justified Trend Evidence</div>
                    <ProvenanceBadge
                      kind={(trend.social_history?.some((p) => p.youtube + p.instagram + p.tiktok > 0)) ? "live" : "cached"}
                      label={(trend.social_history?.some((p) => p.youtube + p.instagram + p.tiktok > 0)) ? "LIVE 13W HISTORY" : "SNAPSHOT"}
                    />
                  </div>
                  <TrendDetail trend={trend} onBackfill={handleSingleBackfill} backfilling={backfilling} />
                </div>
                <DesignPanel trendId={trend.id} trendName={trend.name} />
              </>
            ) : (
              <>
                <DesignPanel trendId={trend.id} trendName={trend.name} />
                <div className={styles.dataSection}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
                    <div className={styles.dataSectionLabel} style={{ marginBottom: 0 }}>Justified Trend Evidence</div>
                    <ProvenanceBadge
                      kind={(trend.social_history?.some((p) => p.youtube + p.instagram + p.tiktok > 0)) ? "live" : "cached"}
                      label={(trend.social_history?.some((p) => p.youtube + p.instagram + p.tiktok > 0)) ? "LIVE 13W HISTORY" : "SNAPSHOT"}
                    />
                  </div>
                  <TrendDetail trend={trend} onBackfill={handleSingleBackfill} backfilling={backfilling} />
                </div>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
