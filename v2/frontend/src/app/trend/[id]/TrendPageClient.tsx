"use client";

import Link from "next/link";
import useSWR from "swr";
import { fetchTrend } from "@/lib/api";
import type { Trend } from "@/lib/types";
import TrendDetail from "@/components/TrendDetail";
import DesignPanel from "@/components/DesignPanel";
import styles from "./page.module.scss";

export default function TrendPageClient({ id }: { id: string }) {
  const { data: trend, error, isLoading } = useSWR<Trend>(
    `trend-${id}`,
    () => fetchTrend(id),
    { revalidateOnFocus: false }
  );

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link href="/" className={styles.back}>
          ← Dashboard
        </Link>
        {trend && (
          <span className={styles.breadcrumb}>{trend.name}</span>
        )}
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
              {trend.summary && (
                <p className={styles.trendSummary}>{trend.summary}</p>
              )}
            </div>

            {/* Design panel — first, above the fold */}
            <DesignPanel trendId={trend.id} trendName={trend.name} />

            {/* Data detail — below the fold, labelled as the evidence */}
            <div className={styles.dataSection}>
              <div className={styles.dataSectionLabel}>The data behind this</div>
              <TrendDetail trend={trend} />
            </div>
          </>
        )}
      </main>
    </div>
  );
}
