"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import useSWR from "swr";
import {
  fetchBackfillStatus,
  fetchDashboard,
  fetchRefreshStatus,
  triggerBackfill,
  triggerRefresh,
} from "@/lib/api";
import type {
  DashboardResponse,
  Recommendation,
  RefreshJob,
} from "@/lib/types";
import TrendCard from "@/components/TrendCard";
import PreviewModal from "@/components/PreviewModal";
import SubmitTrendModal from "@/components/SubmitTrendModal";
import type { Trend } from "@/lib/types";
import styles from "./page.module.scss";

type RecFilter = Recommendation | "ALL";

const REGIONS = [
  { code: "ALL", label: "All Markets" },
  { code: "GB", label: "🇬🇧 UK" },
  { code: "ES", label: "🇪🇸 Spain" },
  { code: "FR", label: "🇫🇷 France" },
  { code: "PL", label: "🇵🇱 Poland" },
];

function formatAge(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function DashboardPage() {
  const [regionTab, setRegionTab] = useState<string>("ALL");

  const { data, error, isLoading, mutate } = useSWR<DashboardResponse>(
    ["dashboard", regionTab],
    () => fetchDashboard(regionTab === "ALL" ? undefined : regionTab),
    { refreshInterval: 0, revalidateOnFocus: false }
  );

  const [recFilter, setRecFilter] = useState<RecFilter>("ALL");
  const [clusterFilter, setClusterFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [hideAdvisories, setHideAdvisories] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [showSubmit, setShowSubmit] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [backfilling, setBackfilling] = useState(false);
  const [backfillMsg, setBackfillMsg] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const backfillPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const previewRegions =
    regionTab === "ALL"
      ? ["GB", "ES", "FR", "PL"]
      : [regionTab];

  const handleRefreshStarted = (job: RefreshJob) => {
    if (!job.job_id) return;
    setRefreshing(true);
    setRefreshError(null);
    pollRef.current = setInterval(async () => {
      try {
        const status = await fetchRefreshStatus(job.job_id!);
        if (status.status === "done") {
          stopPolling();
          setRefreshing(false);
          mutate();
        } else if (status.status === "failed") {
          stopPolling();
          setRefreshing(false);
          setRefreshError(status.error ?? "Refresh failed");
        }
      } catch {
        stopPolling();
        setRefreshing(false);
      }
    }, 3000);
  };

  const handleTrendSubmitted = (trend: Trend) => {
    mutate(
      (current) =>
        current
          ? { ...current, trends: [...current.trends, trend] }
          : current,
      { revalidate: false }
    );
  };

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => () => stopPolling(), [stopPolling]);
  useEffect(() => () => { if (backfillPollRef.current) clearInterval(backfillPollRef.current); }, []);

  const handleBackfill = async () => {
    if (backfilling) return;
    setBackfilling(true);
    setBackfillMsg(null);
    try {
      const job = await triggerBackfill();
      if (!job.job_id) {
        setBackfilling(false);
        setBackfillMsg(job.message ?? "Could not start backfill");
        return;
      }
      backfillPollRef.current = setInterval(async () => {
        try {
          const status = await fetchBackfillStatus(job.job_id!);
          if (status.status === "done") {
            clearInterval(backfillPollRef.current!);
            backfillPollRef.current = null;
            setBackfilling(false);
            setBackfillMsg("Backfill complete");
            mutate();
            setTimeout(() => setBackfillMsg(null), 4000);
          } else if (status.status === "failed") {
            clearInterval(backfillPollRef.current!);
            backfillPollRef.current = null;
            setBackfilling(false);
            setBackfillMsg(status.error ?? "Backfill failed");
          }
        } catch {
          clearInterval(backfillPollRef.current!);
          backfillPollRef.current = null;
          setBackfilling(false);
        }
      }, 5000);
    } catch {
      setBackfilling(false);
      setBackfillMsg("Could not start backfill");
    }
  };

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setRefreshError(null);
    try {
      const job: RefreshJob = await triggerRefresh(regionTab === "ALL" ? undefined : regionTab);
      if (!job.job_id) {
        setRefreshing(false);
        return;
      }
      pollRef.current = setInterval(async () => {
        try {
          const status = await fetchRefreshStatus(job.job_id!);
          if (status.status === "done") {
            stopPolling();
            setRefreshing(false);
            mutate();
          } else if (status.status === "failed") {
            stopPolling();
            setRefreshing(false);
            setRefreshError(status.error ?? "Refresh failed");
          }
        } catch {
          stopPolling();
          setRefreshing(false);
        }
      }, 3000);
    } catch {
      setRefreshing(false);
      setRefreshError("Could not start refresh");
    }
  };

  const trends = data?.trends ?? [];
  const clusters = data?.clusters ?? [];

  const filtered = trends.filter((t) => {
    if (recFilter !== "ALL" && t.recommendation !== recFilter) return false;
    if (clusterFilter && t.cluster !== clusterFilter) return false;
    if (hideAdvisories && t.safety_advisory.flagged) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      if (!t.name.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const hotToday = filtered.filter((t) => t.recommendation === "BUY");
  const mightBeRelevant = filtered.filter((t) => t.recommendation !== "BUY");

  const noData = !isLoading && !error && trends.length === 0;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.logo}>
            <span className={styles.logoMark}>P</span>
            <div>
              <div className={styles.logoTitle}>Trend Radar</div>
              <div className={styles.logoSub}>Music · Primark Licensing</div>
            </div>
          </div>
        </div>
        <div className={styles.headerRight}>
          {data?.refreshed_at && (
            <span className={styles.refreshTime}>
              Updated {formatAge(data.refreshed_at)}
            </span>
          )}
          <button
            className={styles.addTrendBtn}
            onClick={() => setShowSubmit(true)}
          >
            + Add Trend
          </button>
          <button
            className={styles.backfillBtn}
            onClick={handleBackfill}
            disabled={backfilling || refreshing}
            title="Fetch TikTok + Instagram social history via Apify"
          >
            {backfilling ? "Backfilling…" : "Backfill"}
          </button>
          <button
            className={styles.previewBtn}
            onClick={() => setShowPreview(true)}
            disabled={refreshing}
          >
            Preview
          </button>
          <button
            className={styles.refreshBtn}
            onClick={handleRefresh}
            disabled={refreshing}
          >
            <span className={refreshing ? styles.spinnerIcon : styles.refreshIcon}>
              {refreshing ? "○" : "↻"}
            </span>
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </header>

      {refreshError && (
        <div className={styles.errorBanner}>{refreshError}</div>
      )}
      {backfillMsg && (
        <div className={backfillMsg.toLowerCase().includes("fail") || backfillMsg.toLowerCase().includes("error") ? styles.errorBanner : styles.infoBanner}>
          {backfillMsg}
        </div>
      )}

      <nav className={styles.regionTabs}>
        {REGIONS.map((r) => (
          <button
            key={r.code}
            className={`${styles.regionTab} ${regionTab === r.code ? styles.activeTab : ""}`}
            onClick={() => {
              setRegionTab(r.code);
              setClusterFilter(null);
            }}
          >
            {r.label}
          </button>
        ))}
      </nav>

      <div className={styles.body}>
        <aside className={styles.sidebar}>
          <div className={styles.sidebarSection}>
            <div className={styles.sidebarLabel}>Signal</div>
            <div className={styles.filterGroup}>
              {(["ALL", "BUY", "WATCH", "REMOVE"] as RecFilter[]).map((r) => (
                <button
                  key={r}
                  className={[
                    styles.filterBtn,
                    recFilter === r ? styles.active : "",
                    r !== "ALL" ? styles[r.toLowerCase() as "buy" | "watch" | "remove"] : "",
                  ].join(" ")}
                  onClick={() => setRecFilter(r)}
                >
                  {r}
                </button>
              ))}
            </div>
            <label className={styles.checkLabel}>
              <input
                type="checkbox"
                checked={hideAdvisories}
                onChange={(e) => setHideAdvisories(e.target.checked)}
              />
              Hide advisories
            </label>
          </div>

          {clusters.length > 0 && (
            <div className={styles.sidebarSection}>
              <div className={styles.sidebarLabel}>Clusters</div>
              <button
                className={`${styles.clusterBtn} ${clusterFilter === null ? styles.active : ""}`}
                onClick={() => setClusterFilter(null)}
              >
                All clusters
              </button>
              {clusters.map((c) => (
                <button
                  key={c.id}
                  className={`${styles.clusterBtn} ${clusterFilter === c.name ? styles.active : ""}`}
                  onClick={() =>
                    setClusterFilter(clusterFilter === c.name ? null : c.name)
                  }
                >
                  {c.name}
                  <span className={styles.clusterCount}>{c.trend_ids.length}</span>
                </button>
              ))}
            </div>
          )}

          {data && (
            <div className={styles.sidebarStats}>
              <div className={styles.miniStat}>
                <span>{data.total_classified_music}</span> artists found
              </div>
              <div className={styles.miniStat}>
                <span>{data.trends.length}</span> enriched
              </div>
            </div>
          )}
        </aside>

        <main className={styles.main}>
          <div className={styles.searchBar}>
            <input
              className={styles.searchInput}
              type="text"
              placeholder="Search artists…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {filtered.length > 0 && (
              <span className={styles.resultCount}>
                {filtered.length} trend{filtered.length !== 1 ? "s" : ""}
              </span>
            )}
          </div>

          {isLoading && (
            <div className={styles.grid}>
              {Array.from({ length: 9 }).map((_, i) => (
                <div key={i} className={`${styles.skeletonCard} skeleton`} />
              ))}
            </div>
          )}

          {error && !isLoading && (
            <div className={styles.emptyState}>
              <div className={styles.emptyIcon}>⚡</div>
              <div className={styles.emptyTitle}>No data yet</div>
              <div className={styles.emptyBody}>
                Click <strong>Refresh</strong> to run the first discovery. This takes 3–8 minutes.
              </div>
            </div>
          )}

          {noData && !refreshing && (
            <div className={styles.emptyState}>
              <div className={styles.emptyIcon}>🎵</div>
              <div className={styles.emptyTitle}>Ready to discover</div>
              <div className={styles.emptyBody}>
                Click <strong>Refresh</strong> to run the discovery pipeline.
              </div>
            </div>
          )}

          {refreshing && trends.length === 0 && (
            <div className={styles.emptyState}>
              <div className={styles.emptyIcon}>⏳</div>
              <div className={styles.emptyTitle}>Discovering trends…</div>
              <div className={styles.emptyBody}>
                Collecting from Google Trends, YouTube, Reddit, TikTok and Instagram. Takes 3–8 minutes.
              </div>
            </div>
          )}

          {hotToday.length > 0 && (
            <div className={styles.section}>
              <div className={styles.sectionHeader}>
                <span className={styles.sectionTitle}>Hot topics today</span>
                <span className={styles.sectionCount}>{hotToday.length}</span>
              </div>
              <div className={styles.grid}>
                {hotToday.map((trend) => (
                  <TrendCard key={trend.id} trend={trend} />
                ))}
              </div>
            </div>
          )}

          {mightBeRelevant.length > 0 && (
            <div className={styles.section}>
              <div className={styles.sectionHeader}>
                <span className={styles.sectionTitle}>Might be relevant</span>
                <span className={styles.sectionCount}>{mightBeRelevant.length}</span>
              </div>
              <div className={styles.grid}>
                {mightBeRelevant.map((trend) => (
                  <TrendCard key={trend.id} trend={trend} />
                ))}
              </div>
            </div>
          )}

          {!isLoading && !error && trends.length > 0 && filtered.length === 0 && (
            <div className={styles.emptyState}>
              <div className={styles.emptyTitle}>No matches</div>
              <div className={styles.emptyBody}>
                Try adjusting your filters or search.
              </div>
            </div>
          )}
        </main>
      </div>

      {showSubmit && (
        <SubmitTrendModal
          onClose={() => setShowSubmit(false)}
          onSuccess={handleTrendSubmitted}
        />
      )}

      {showPreview && (
        <PreviewModal
          regions={previewRegions}
          onClose={() => setShowPreview(false)}
          onRefreshStarted={handleRefreshStarted}
        />
      )}
    </div>
  );
}
