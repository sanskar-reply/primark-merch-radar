"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import {
  fetchBackfillStatus,
  fetchCurrentUser,
  fetchDashboard,
  fetchRefreshStatus,
  triggerBackfill,
  triggerRefresh,
} from "@/lib/api";
import type {
  DashboardResponse,
  Recommendation,
  RefreshJob,
  UserProfile,
} from "@/lib/types";
import AuthScreen from "@/components/AuthScreen";
import TrendCard from "@/components/TrendCard";
import HeroCard from "@/components/HeroCard";
import PreviewModal from "@/components/PreviewModal";
import ProfileMenu from "@/components/ProfileMenu";
import SubmitTrendModal from "@/components/SubmitTrendModal";
import ThemeToggle from "@/components/ThemeToggle";
import type { Trend } from "@/lib/types";
import styles from "./page.module.scss";

type RecFilter = Recommendation | "ALL";

const REGIONS = [
  { code: "ALL", label: "All Markets" },
  { code: "GB", label: "🇬🇧 UK" },
  { code: "IE", label: "🇮🇪 Ireland" },
  { code: "ES", label: "🇪🇸 Spain" },
  { code: "FR", label: "🇫🇷 France" },
  { code: "PL", label: "🇵🇱 Poland" },
  { code: "DE", label: "🇩🇪 Germany" },
  { code: "IT", label: "🇮🇹 Italy" },
  { code: "US", label: "🇺🇸 US" },
];

const DEMOGRAPHICS = [
  { code: "all", label: "All Ages" },
  { code: "gen_z", label: "Gen Z (15–25)" },
  { code: "millennial", label: "Millennials (26–40)" },
  { code: "kids_family", label: "Kids & Family" },
];

const TIME_WINDOWS = [
  { days: 7, label: "7d" },
  { days: 30, label: "30d" },
  { days: 90, label: "90d" },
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
  const router = useRouter();
  const [regionTab, setRegionTab] = useState<string>("ALL");
  const [demographic, setDemographic] = useState<string>("all");
  const [timeWindow, setTimeWindow] = useState<number>(90);

  const { data, error, isLoading, mutate } = useSWR<DashboardResponse>(
    ["dashboard", regionTab],
    () => fetchDashboard(regionTab === "ALL" ? undefined : regionTab),
    { refreshInterval: 0, revalidateOnFocus: false }
  );

  const { data: currentUser } = useSWR<UserProfile>(
    "current-user",
    fetchCurrentUser,
    { refreshInterval: 0, revalidateOnFocus: false }
  );

  const [authed, setAuthed] = useState<boolean>(true);
  useEffect(() => {
    try {
      const seen = sessionStorage.getItem("watchit-sso-unlocked");
      if (!seen) setAuthed(false);
    } catch {
      setAuthed(true);
    }
  }, []);

  const handleAuthEnter = () => {
    try {
      sessionStorage.setItem("watchit-sso-unlocked", "1");
    } catch {
      // ignore
    }
    setAuthed(true);
  };

  const handleSignOut = () => {
    try {
      sessionStorage.removeItem("watchit-sso-unlocked");
    } catch {
      // ignore
    }
    setAuthed(false);
  };

  const [recFilter, setRecFilter] = useState<RecFilter>("ALL");
  const [clusterFilter, setClusterFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [showSubmit, setShowSubmit] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [backfilling, setBackfilling] = useState(false);
  const [backfillMsg, setBackfillMsg] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const backfillPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const previewRegions =
    regionTab === "ALL" ? ["GB", "ES", "FR", "PL"] : [regionTab];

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
          ? { ...current, trends: [trend, ...current.trends.filter((t) => t.id !== trend.id)] }
          : current,
      { revalidate: false }
    );
    router.push(`/trend/${trend.id}`);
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
      const job: RefreshJob = await triggerRefresh(
        regionTab === "ALL" ? undefined : regionTab,
        false,
        demographic,
        timeWindow
      );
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
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      if (!t.name.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const buyTrends = filtered.filter((t) => t.recommendation === "BUY");
  const heroTrend = buyTrends[0] ?? null;
  const remainingBuy = buyTrends.slice(1);
  const mightBeRelevant = filtered.filter((t) => t.recommendation !== "BUY");

  const noData = !isLoading && !error && trends.length === 0;

  if (!authed) {
    return <AuthScreen user={currentUser ?? null} onAuthenticated={handleAuthEnter} />;
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.logo}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/primark-logo.png"
              alt="Primark"
              style={{ height: 22, width: "auto", display: "block" }}
            />
            <span style={{ width: 1, height: 20, background: "var(--md-sys-color-outline-variant)" }} />
            <div>
              <div className={styles.logoTitle}>Watch.it</div>
              <div className={styles.logoSub}>Trend Radar · Buying &amp; Licensing</div>
            </div>
          </div>
        </div>
        <div className={styles.headerRight}>
          {data?.refreshed_at && (
            <span className={styles.refreshTime}>
              Updated {formatAge(data.refreshed_at)}
            </span>
          )}
          <button className={styles.addTrendBtn} onClick={() => setShowSubmit(true)}>
            <span className="material-symbols-rounded" style={{ fontSize: 18 }}>add</span>
            Add Trend
          </button>
          <button
            className={styles.backfillBtn}
            onClick={handleBackfill}
            disabled={backfilling || refreshing}
            title="Fetch 13-week historical video/social trajectory"
          >
            <span className="material-symbols-rounded" style={{ fontSize: 18 }}>history</span>
            {backfilling ? "Backfilling…" : "Backfill"}
          </button>
          <button
            className={styles.previewBtn}
            onClick={() => setShowPreview(true)}
            disabled={refreshing}
          >
            <span className="material-symbols-rounded" style={{ fontSize: 18 }}>travel_explore</span>
            Preview
          </button>
          <button
            className={styles.refreshBtn}
            onClick={handleRefresh}
            disabled={refreshing}
          >
            <span className={`material-symbols-rounded ${refreshing ? styles.spinnerIcon : ""}`} style={{ fontSize: 18 }}>
              {refreshing ? "progress_activity" : "refresh"}
            </span>
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
          <ThemeToggle />
          <ProfileMenu user={currentUser ?? null} onSignOut={handleSignOut} />
        </div>

        {(refreshing || backfilling) && (
          <div className={styles.headerProgress} role="progressbar" aria-busy="true">
            <div className={styles.headerProgressBar} />
          </div>
        )}
      </header>

      {refreshError && (
        <div className={styles.errorBanner}>{refreshError}</div>
      )}
      {backfillMsg && (
        <div className={backfillMsg.toLowerCase().includes("fail") || backfillMsg.toLowerCase().includes("error") ? styles.errorBanner : styles.infoBanner}>
          {backfillMsg}
        </div>
      )}

      <nav className={styles.regionTabs} style={{ justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", overflowX: "auto" }}>
          {REGIONS.map((r) => (
            <button
              key={r.code}
              className={`${styles.regionTab} ${regionTab === r.code ? styles.activeTab : ""}`}
              onClick={() => {
                setRegionTab(r.code);
                setRecFilter("ALL");
                setClusterFilter(null);
              }}
            >
              {r.label}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0", flexShrink: 0 }}>
          <select
            aria-label="Target Age Group"
            value={demographic}
            onChange={(e) => setDemographic(e.target.value)}
            style={{
              height: 32,
              padding: "0 10px",
              borderRadius: 9999,
              border: "1px solid var(--md-sys-color-outline-variant)",
              background: "var(--md-sys-color-surface-container)",
              color: "var(--md-sys-color-on-surface)",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {DEMOGRAPHICS.map((d) => (
              <option key={d.code} value={d.code}>{d.label}</option>
            ))}
          </select>
          <div style={{ display: "inline-flex", borderRadius: 9999, background: "var(--md-sys-color-surface-container)", padding: 2 }}>
            {TIME_WINDOWS.map((tw) => (
              <button
                key={tw.days}
                type="button"
                onClick={() => setTimeWindow(tw.days)}
                style={{
                  height: 28,
                  padding: "0 10px",
                  borderRadius: 9999,
                  fontSize: 11,
                  fontWeight: 700,
                  background: timeWindow === tw.days ? "var(--md-sys-color-primary)" : "transparent",
                  color: timeWindow === tw.days ? "var(--md-sys-color-on-primary)" : "var(--md-sys-color-on-surface-variant)",
                  transition: "all 150ms ease",
                }}
              >
                {tw.label}
              </button>
            ))}
          </div>
        </div>
      </nav>

      <main className={styles.main}>
        {/* Executive KPI Strip (borderless M3 tonal pills) */}
        {trends.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
            <button
              type="button"
              onClick={() => setRecFilter(recFilter === "BUY" ? "ALL" : "BUY")}
              style={{
                textAlign: "left",
                padding: "14px 18px",
                borderRadius: 20,
                background: "var(--md-ext-buy-container)",
                color: "var(--md-ext-on-buy-container)",
                display: "flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              <span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", opacity: 0.8 }}>
                Accelerating · BUY
              </span>
              <span style={{ fontSize: 24, fontWeight: 800, fontFamily: "JetBrains Mono, monospace" }}>
                {trends.filter((t) => t.recommendation === "BUY").length}
              </span>
            </button>
            <div
              style={{
                padding: "14px 18px",
                borderRadius: 20,
                background: "var(--md-sys-color-primary-container)",
                color: "var(--md-sys-color-on-primary-container)",
                display: "flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              <span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", opacity: 0.8 }}>
                Signals Tracked
              </span>
              <span style={{ fontSize: 24, fontWeight: 800, fontFamily: "JetBrains Mono, monospace" }}>
                {trends.length}
              </span>
            </div>
            <div
              style={{
                padding: "14px 18px",
                borderRadius: 20,
                background: "var(--md-sys-color-surface-container)",
                color: "var(--md-sys-color-on-surface)",
                display: "flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              <span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--md-sys-color-on-surface-variant)" }}>
                Cultural Waves
              </span>
              <span style={{ fontSize: 24, fontWeight: 800, fontFamily: "JetBrains Mono, monospace" }}>
                {clusters.length}
              </span>
            </div>
            <div
              style={{
                padding: "14px 18px",
                borderRadius: 20,
                background: "var(--md-ext-watch-container)",
                color: "var(--md-ext-on-watch-container)",
                display: "flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              <span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", opacity: 0.8 }}>
                Safety Advisories
              </span>
              <span style={{ fontSize: 24, fontWeight: 800, fontFamily: "JetBrains Mono, monospace" }}>
                {trends.filter((t) => t.safety_advisory?.flagged).length}
              </span>
            </div>
          </div>
        )}

        {/* Filter bar */}
        <div className={styles.filterBar}>
          <div className={styles.filterPills}>
            {(["ALL", "BUY", "WATCH", "REMOVE"] as RecFilter[]).map((r) => (
              <button
                key={r}
                className={[
                  styles.filterPill,
                  recFilter === r ? styles.activePill : "",
                  r !== "ALL" ? styles[`pill${r}` as keyof typeof styles] : "",
                ].join(" ")}
                onClick={() => setRecFilter(r)}
              >
                {r === "ALL" ? "All signals" : r}
              </button>
            ))}
            {clusters.length > 0 && (
              <>
                <span className={styles.pillDivider} />
                {clusters.map((c) => (
                  <button
                    key={c.id}
                    className={`${styles.filterPill} ${clusterFilter === c.name ? styles.activeClusterPill : ""}`}
                    onClick={() => setClusterFilter(clusterFilter === c.name ? null : c.name)}
                  >
                    {c.name}
                    <span className={styles.pillCount}>{c.trend_ids.length}</span>
                  </button>
                ))}
              </>
            )}
          </div>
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

        {error && !isLoading && !refreshing && (
          <div className={styles.emptyState}>
            <div className={styles.emptyIcon}>⚡</div>
            <div className={styles.emptyTitle}>No data yet</div>
            <div className={styles.emptyBody}>
              Click <strong>Refresh</strong> to run the first discovery (~20–45 seconds).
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
            <span className={`material-symbols-rounded ${styles.spinnerIcon}`} style={{ fontSize: 34, color: "var(--md-sys-color-brand)" }}>
              progress_activity
            </span>
            <div className={styles.emptyTitle}>
              Discovering {REGIONS.find((r) => r.code === regionTab)?.label ?? "market"} trends…
            </div>
            <div className={styles.emptyBody}>
              Synthesising Google Trends, Apple Music, YouTube &amp; live press signals (~15–30 seconds).
            </div>
          </div>
        )}

        {/* Hero card — top BUY trend */}
        {heroTrend && recFilter === "ALL" && !clusterFilter && !searchQuery && (
          <HeroCard trend={heroTrend} />
        )}

        {/* Remaining BUY trends */}
        {(recFilter !== "ALL" ? buyTrends : remainingBuy).length > 0 && (
          <div className={styles.section}>
            <div className={styles.sectionHeader}>
              <span className={styles.sectionTitle}>Hot topics today</span>
              <span className={styles.sectionCount}>
                {(recFilter !== "ALL" ? buyTrends : remainingBuy).length}
              </span>
            </div>
            <div className={styles.grid}>
              {(recFilter !== "ALL" ? buyTrends : remainingBuy).map((trend) => (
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

      {(refreshing || backfilling) && (
        <div className={styles.floatingToast} role="status">
          <span className={styles.pulseDot} />
          <span>
            {refreshing
              ? `Updating ${REGIONS.find((r) => r.code === regionTab)?.label ?? regionTab} · ${DEMOGRAPHICS.find((d) => d.code === demographic)?.label ?? "All Ages"} · ${timeWindow}d`
              : "Backfilling 13-week YouTube trajectories…"}
          </span>
        </div>
      )}

      {showSubmit && (
        <SubmitTrendModal
          activeRegion={regionTab}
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
