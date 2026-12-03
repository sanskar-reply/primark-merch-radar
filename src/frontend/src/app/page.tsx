"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import {
  fetchCurrentUser,
  fetchDashboard,
  fetchRefreshStatus,
  fetchWatchlist,
  setAuthTokenProvider,
  triggerRefresh,
  updateWatchlist,
} from "@/lib/api";
import { isFirebaseConfigured, signOutFirebase, subscribeFirebaseAuth } from "@/lib/firebase";
import type {
  DashboardResponse,
  Recommendation,
  RefreshJob,
  UserProfile,
  WatchlistResponse,
  WatchlistStatus,
} from "@/lib/types";
import AuthScreen from "@/components/AuthScreen";
import TrendCard from "@/components/TrendCard";
import HeroCard from "@/components/HeroCard";
import HistoryLogModal from "@/components/HistoryLogModal";
import MarketCompareModal from "@/components/MarketCompareModal";
import PreviewModal from "@/components/PreviewModal";
import ProfileMenu from "@/components/ProfileMenu";
import SubmitTrendModal from "@/components/SubmitTrendModal";
import ThemeToggle from "@/components/ThemeToggle";
import type { Trend } from "@/lib/types";
import styles from "./page.module.scss";

type RecFilter = Recommendation | "ALL";

const CORE_REGIONS = [
  { code: "GB", label: "🇬🇧 United Kingdom" },
  { code: "ES", label: "🇪🇸 Spain" },
  { code: "IE", label: "🇮🇪 Ireland" },
  { code: "FR", label: "🇫🇷 France" },
  { code: "DE", label: "🇩🇪 Germany" },
  { code: "US", label: "🇺🇸 United States" },
];

const EU_GROWTH_REGIONS = [
  { code: "IT", label: "🇮🇹 Italy" },
  { code: "PL", label: "🇵🇱 Poland" },
];

const REGIONS = [
  { code: "ALL", label: "All Markets" },
  ...CORE_REGIONS,
  ...EU_GROWTH_REGIONS,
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

  const { data: watchlistData, mutate: mutateWatchlist } = useSWR<WatchlistResponse>(
    "buyer-watchlist",
    fetchWatchlist,
    { refreshInterval: 0, revalidateOnFocus: false }
  );

  const watchlistMap = watchlistData?.items ?? {};

  const handleToggleWatch = async (trendId: string, nextStatus: WatchlistStatus) => {
    try {
      const updated = await updateWatchlist(trendId, nextStatus);
      mutateWatchlist(updated, { revalidate: false });
    } catch {
      // ignore transient errors
    }
  };

  const [authed, setAuthed] = useState<boolean>(true);
  useEffect(() => {
    if (isFirebaseConfigured()) {
      const unsub = subscribeFirebaseAuth((fbUser) => {
        if (fbUser) {
          setAuthTokenProvider(() => fbUser.getIdToken());
          setAuthed(true);
        } else {
          setAuthTokenProvider(null);
          setAuthed(false);
        }
      });
      return () => unsub();
    }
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

  const handleSignOut = async () => {
    await signOutFirebase();
    setAuthTokenProvider(null);
    try {
      sessionStorage.removeItem("watchit-sso-unlocked");
    } catch {
      // ignore
    }
    setAuthed(false);
  };

  const [recFilter, setRecFilter] = useState<RecFilter>("ALL");
  const [bqOnly, setBqOnly] = useState(false);
  const [shortlistOnly, setShortlistOnly] = useState(false);
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [clusterFilter, setClusterFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [showSubmit, setShowSubmit] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showCompare, setShowCompare] = useState(false);
  const [showToolsMenu, setShowToolsMenu] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const previewRegions =
    regionTab === "ALL" ? ["GB", "ES", "IE", "FR", "DE", "US"] : [regionTab];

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
    if (bqOnly && !(t.google_trends_history && t.google_trends_history.length >= 2)) return false;
    if (shortlistOnly && !watchlistMap[t.id]) return false;
    if (flaggedOnly && !t.safety_advisory?.flagged) return false;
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
            className={styles.refreshBtn}
            onClick={handleRefresh}
            disabled={refreshing}
          >
            <span className={`material-symbols-rounded ${refreshing ? styles.spinnerIcon : ""}`} style={{ fontSize: 18 }}>
              {refreshing ? "progress_activity" : "refresh"}
            </span>
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>

          {/* Compact Hamburger Tools Menu (Cross-Market, History Log, Live Web Scan) */}
          <div style={{ position: "relative" }}>
            <button
              type="button"
              className={styles.previewBtn}
              onClick={() => setShowToolsMenu((o) => !o)}
              aria-label="Tools menu"
              title="Compare Markets, History Log & Live Web Scan"
              style={{ padding: "0 12px" }}
            >
              <span className="material-symbols-rounded" style={{ fontSize: 20 }}>menu</span>
            </button>
            {showToolsMenu && (
              <div
                style={{
                  position: "absolute",
                  top: "calc(100% + 8px)",
                  right: 0,
                  minWidth: 230,
                  borderRadius: 16,
                  padding: 6,
                  background: "var(--md-sys-color-surface-container-high)",
                  border: "1px solid var(--md-sys-color-outline-variant)",
                  boxShadow: "0 12px 32px rgba(0,0,0,0.22)",
                  zIndex: 50,
                  display: "flex",
                  flexDirection: "column",
                  gap: 2,
                }}
              >
                <button
                  type="button"
                  onClick={() => { setShowToolsMenu(false); setShowCompare(true); }}
                  style={{
                    display: "flex", alignItems: "center", gap: 10, padding: "10px 12px",
                    borderRadius: 10, background: "transparent", color: "var(--md-sys-color-on-surface)",
                    fontSize: 13, fontWeight: 600, cursor: "pointer", textAlign: "left",
                  }}
                >
                  <span className="material-symbols-rounded" style={{ fontSize: 18, color: "var(--md-sys-color-primary)" }}>compare_arrows</span>
                  Cross-Market Plays
                </button>
                <button
                  type="button"
                  onClick={() => { setShowToolsMenu(false); setShowHistory(true); }}
                  style={{
                    display: "flex", alignItems: "center", gap: 10, padding: "10px 12px",
                    borderRadius: 10, background: "transparent", color: "var(--md-sys-color-on-surface)",
                    fontSize: 13, fontWeight: 600, cursor: "pointer", textAlign: "left",
                  }}
                >
                  <span className="material-symbols-rounded" style={{ fontSize: 18, color: "var(--md-sys-color-primary)" }}>history</span>
                  Historical Trend Log
                </button>
                <button
                  type="button"
                  onClick={() => { setShowToolsMenu(false); setShowPreview(true); }}
                  disabled={refreshing}
                  style={{
                    display: "flex", alignItems: "center", gap: 10, padding: "10px 12px",
                    borderRadius: 10, background: "transparent", color: "var(--md-sys-color-on-surface)",
                    fontSize: 13, fontWeight: 600, cursor: "pointer", textAlign: "left",
                  }}
                >
                  <span className="material-symbols-rounded" style={{ fontSize: 18, color: "var(--md-sys-color-primary)" }}>travel_explore</span>
                  Live Web Scan (Preview)
                </button>
              </div>
            )}
          </div>

          <ThemeToggle />
          <ProfileMenu user={currentUser ?? null} onSignOut={handleSignOut} />
        </div>

        {refreshing && (
          <div className={styles.headerProgress} role="progressbar" aria-busy="true">
            <div className={styles.headerProgressBar} />
          </div>
        )}
      </header>

      {refreshError && (
        <div className={styles.errorBanner}>{refreshError}</div>
      )}

      <nav className={styles.regionTabs} style={{ justifyContent: "space-between", alignItems: "center", padding: "8px 24px", gap: 12, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <select
            aria-label="Market"
            value={regionTab}
            onChange={(e) => {
              setRegionTab(e.target.value);
              setRecFilter("ALL");
              setClusterFilter(null);
            }}
            style={{
              height: 34,
              padding: "0 12px",
              borderRadius: 9999,
              border: "1px solid var(--md-sys-color-outline-variant)",
              background: "var(--md-sys-color-surface-container)",
              color: "var(--md-sys-color-on-surface)",
              fontSize: 13,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            <option value="ALL">🌍 All Markets (Core + EU Growth)</option>
            <optgroup label="Core Primark Markets">
              {CORE_REGIONS.map((r) => (
                <option key={r.code} value={r.code}>{r.label}</option>
              ))}
            </optgroup>
            <optgroup label="EU Growth Markets">
              {EU_GROWTH_REGIONS.map((r) => (
                <option key={r.code} value={r.code}>{r.label}</option>
              ))}
            </optgroup>
          </select>

          <select
            aria-label="Target Age Group"
            value={demographic}
            onChange={(e) => setDemographic(e.target.value)}
            style={{
              height: 34,
              padding: "0 12px",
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
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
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
        {/* 4 Clickable Executive Command KPI Cards */}
        {trends.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(185px, 1fr))", gap: 12 }}>
            <button
              type="button"
              onClick={() => {
                setRecFilter(recFilter === "BUY" ? "ALL" : "BUY");
                setShortlistOnly(false);
                setFlaggedOnly(false);
              }}
              style={{
                textAlign: "left",
                padding: "14px 18px",
                borderRadius: 20,
                cursor: "pointer",
                background: "var(--md-ext-buy-container)",
                color: "var(--md-ext-on-buy-container)",
                outline: recFilter === "BUY" ? "2px solid var(--md-ext-buy)" : "none",
                display: "flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              <span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", opacity: 0.85 }}>
                Ready to Buy · 2w Drop
              </span>
              <span style={{ fontSize: 24, fontWeight: 800, fontFamily: "JetBrains Mono, monospace" }}>
                {trends.filter((t) => t.recommendation === "BUY").length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShortlistOnly(!shortlistOnly);
                setRecFilter("ALL");
                setFlaggedOnly(false);
              }}
              style={{
                textAlign: "left",
                padding: "14px 18px",
                borderRadius: 20,
                cursor: "pointer",
                background: "var(--md-sys-color-primary-container)",
                color: "var(--md-sys-color-on-primary-container)",
                outline: shortlistOnly ? "2px solid var(--md-sys-color-primary)" : "none",
                display: "flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              <span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", opacity: 0.85 }}>
                ★ My Buying Pipeline
              </span>
              <span style={{ fontSize: 24, fontWeight: 800, fontFamily: "JetBrains Mono, monospace" }}>
                {Object.keys(watchlistMap).length}
                <span style={{ fontSize: 12, fontWeight: 600, marginLeft: 8, opacity: 0.8 }}>
                  ({Object.values(watchlistMap).filter((w) => w.status === "approved").length} approved)
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowCompare(true)}
              style={{
                textAlign: "left",
                padding: "14px 18px",
                borderRadius: 20,
                cursor: "pointer",
                background: "var(--md-sys-color-surface-container)",
                color: "var(--md-sys-color-on-surface)",
                display: "flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              <span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--md-sys-color-primary)" }}>
                Cross-Market Plays ↗
              </span>
              <span style={{ fontSize: 14, fontWeight: 700, marginTop: 4 }}>
                Where to stock first
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setFlaggedOnly(!flaggedOnly);
                setRecFilter("ALL");
                setShortlistOnly(false);
              }}
              style={{
                textAlign: "left",
                padding: "14px 18px",
                borderRadius: 20,
                cursor: "pointer",
                background: "var(--md-ext-watch-container)",
                color: "var(--md-ext-on-watch-container)",
                outline: flaggedOnly ? "2px solid var(--md-ext-watch)" : "none",
                display: "flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              <span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", opacity: 0.85 }}>
                Safety Advisories
              </span>
              <span style={{ fontSize: 24, fontWeight: 800, fontFamily: "JetBrains Mono, monospace" }}>
                {trends.filter((t) => t.safety_advisory?.flagged).length}
              </span>
            </button>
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
            <button
              className={`${styles.filterPill} ${bqOnly ? styles.activeClusterPill : ""}`}
              onClick={() => setBqOnly(!bqOnly)}
              title="Filter to trends with real BigQuery Google Trends 52-week curves"
            >
              Google Trends (BQ)
              <span className={styles.pillCount}>
                {trends.filter((t) => t.google_trends_history && t.google_trends_history.length >= 2).length}
              </span>
            </button>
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

        {/* Dedicated 2-Lane Pipeline View when My Buying Pipeline is selected */}
        {shortlistOnly ? (
          <>
            {filtered.filter((t) => watchlistMap[t.id]?.status === "approved").length > 0 && (
              <div className={styles.section}>
                <div className={styles.sectionHeader}>
                  <span className={styles.sectionTitle}>✓ Approved for 2-Week Production Drop</span>
                  <span className={styles.sectionCount}>
                    {filtered.filter((t) => watchlistMap[t.id]?.status === "approved").length}
                  </span>
                </div>
                <div className={styles.grid}>
                  {filtered
                    .filter((t) => watchlistMap[t.id]?.status === "approved")
                    .map((trend) => (
                      <TrendCard
                        key={trend.id}
                        trend={trend}
                        watchStatus={watchlistMap[trend.id]?.status ?? null}
                        onToggleWatch={handleToggleWatch}
                      />
                    ))}
                </div>
              </div>
            )}
            {filtered.filter((t) => watchlistMap[t.id]?.status !== "approved").length > 0 && (
              <div className={styles.section}>
                <div className={styles.sectionHeader}>
                  <span className={styles.sectionTitle}>★ Shortlisted &amp; Watching</span>
                  <span className={styles.sectionCount}>
                    {filtered.filter((t) => watchlistMap[t.id]?.status !== "approved").length}
                  </span>
                </div>
                <div className={styles.grid}>
                  {filtered
                    .filter((t) => watchlistMap[t.id]?.status !== "approved")
                    .map((trend) => (
                      <TrendCard
                        key={trend.id}
                        trend={trend}
                        watchStatus={watchlistMap[trend.id]?.status ?? null}
                        onToggleWatch={handleToggleWatch}
                      />
                    ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            {/* Hero card — top BUY trend */}
            {heroTrend && recFilter === "ALL" && !flaggedOnly && !bqOnly && !clusterFilter && !searchQuery && (
              <HeroCard key={heroTrend.id} trend={heroTrend} />
            )}

            {/* Remaining BUY trends */}
            {(recFilter !== "ALL" || flaggedOnly || bqOnly ? buyTrends : remainingBuy).length > 0 && (
              <div className={styles.section}>
                <div className={styles.sectionHeader}>
                  <span className={styles.sectionTitle}>Ready for 2-week production</span>
                  <span className={styles.sectionCount}>
                    {(recFilter !== "ALL" || flaggedOnly || bqOnly ? buyTrends : remainingBuy).length}
                  </span>
                </div>
                <div className={styles.grid}>
                  {(recFilter !== "ALL" || flaggedOnly || bqOnly ? buyTrends : remainingBuy).map((trend) => (
                    <TrendCard
                      key={trend.id}
                      trend={trend}
                      watchStatus={watchlistMap[trend.id]?.status ?? null}
                      onToggleWatch={handleToggleWatch}
                    />
                  ))}
                </div>
              </div>
            )}

            {mightBeRelevant.length > 0 && (
              <div className={styles.section}>
                <div className={styles.sectionHeader}>
                  <span className={styles.sectionTitle}>Monitoring</span>
                  <span className={styles.sectionCount}>{mightBeRelevant.length}</span>
                </div>
                <div className={styles.grid}>
                  {mightBeRelevant.map((trend) => (
                    <TrendCard
                      key={trend.id}
                      trend={trend}
                      watchStatus={watchlistMap[trend.id]?.status ?? null}
                      onToggleWatch={handleToggleWatch}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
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

      {refreshing && (
        <div className={styles.floatingToast} role="status">
          <span className={styles.pulseDot} />
          <span>
            Updating {REGIONS.find((r) => r.code === regionTab)?.label ?? regionTab} · {DEMOGRAPHICS.find((d) => d.code === demographic)?.label ?? "All Ages"} · {timeWindow}d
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
          onTrendAdded={(created) => {
            mutate(
              (current) =>
                current
                  ? { ...current, trends: [created, ...current.trends.filter((t) => t.id !== created.id)] }
                  : current,
              { revalidate: false }
            );
          }}
        />
      )}

      {showHistory && (
        <HistoryLogModal
          activeRegion={regionTab}
          onClose={() => setShowHistory(false)}
        />
      )}

      {showCompare && (
        <MarketCompareModal
          onClose={() => setShowCompare(false)}
        />
      )}
    </div>
  );
}
