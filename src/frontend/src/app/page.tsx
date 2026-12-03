"use client";

import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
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
  Trend,
  UserProfile,
  WatchlistResponse,
  WatchlistStatus,
} from "@/lib/types";
import AuthScreen from "@/components/AuthScreen";
import TrendCard from "@/components/TrendCard";
import HeroCard from "@/components/HeroCard";
import ProfileMenu from "@/components/ProfileMenu";
import ThemeToggle from "@/components/ThemeToggle";
import styles from "./page.module.scss";

const HistoryLogModal = dynamic(() => import("@/components/HistoryLogModal"), { ssr: false });
const MarketCompareModal = dynamic(() => import("@/components/MarketCompareModal"), { ssr: false });
const PreviewModal = dynamic(() => import("@/components/PreviewModal"), { ssr: false });
const SubmitTrendModal = dynamic(() => import("@/components/SubmitTrendModal"), { ssr: false });

interface ToolsMenuProps {
  refreshing: boolean;
  onOpenCompare: () => void;
  onOpenHistory: () => void;
  onOpenPreview: () => void;
}

const ToolsMenu = memo(function ToolsMenu({
  refreshing,
  onOpenCompare,
  onOpenHistory,
  onOpenPreview,
}: ToolsMenuProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  return (
    <div ref={wrapRef} style={{ position: "relative" }}>
      <button
        type="button"
        className={styles.previewBtn}
        onClick={() => setOpen((o) => !o)}
        aria-label="Tools menu"
        aria-expanded={open}
        title="Compare Markets, History Log & Live Web Scan"
        style={{ padding: "0 12px" }}
      >
        <span className="material-symbols-rounded" style={{ fontSize: 20 }}>menu</span>
      </button>
      {open && (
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
            onClick={() => { setOpen(false); onOpenCompare(); }}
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
            onClick={() => { setOpen(false); onOpenHistory(); }}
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
            onClick={() => { setOpen(false); onOpenPreview(); }}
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
  );
});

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

  const watchlistMap = useMemo(() => watchlistData?.items ?? {}, [watchlistData?.items]);

  const handleToggleWatch = useCallback(
    async (trendId: string, nextStatus: WatchlistStatus) => {
      try {
        const updated = await updateWatchlist(trendId, nextStatus);
        mutateWatchlist(updated, { revalidate: false });
      } catch {
        // ignore transient errors
      }
    },
    [mutateWatchlist]
  );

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

  const handleAuthEnter = useCallback(() => {
    try {
      sessionStorage.setItem("watchit-sso-unlocked", "1");
    } catch {
      // ignore
    }
    setAuthed(true);
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOutFirebase();
    setAuthTokenProvider(null);
    try {
      sessionStorage.removeItem("watchit-sso-unlocked");
    } catch {
      // ignore
    }
    setAuthed(false);
  }, []);

  const [recFilter, setRecFilter] = useState<RecFilter>("ALL");
  const [bqOnly, setBqOnly] = useState(false);
  const [shortlistOnly, setShortlistOnly] = useState(false);
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [clusterFilter, setClusterFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearch = useDeferredValue(searchQuery);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [showSubmit, setShowSubmit] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showCompare, setShowCompare] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const handleOpenCompare = useCallback(() => setShowCompare(true), []);
  const handleOpenHistory = useCallback(() => setShowHistory(true), []);
  const handleOpenPreview = useCallback(() => setShowPreview(true), []);
  const handleCloseSubmit = useCallback(() => setShowSubmit(false), []);
  const handleClosePreview = useCallback(() => setShowPreview(false), []);
  const handleCloseHistory = useCallback(() => setShowHistory(false), []);
  const handleCloseCompare = useCallback(() => setShowCompare(false), []);

  const previewRegions = useMemo(
    () => (regionTab === "ALL" ? ["GB", "ES", "IE", "FR", "DE", "US"] : [regionTab]),
    [regionTab]
  );

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => () => stopPolling(), [stopPolling]);

  const handleRefreshStarted = useCallback(
    (job: RefreshJob) => {
      if (!job.job_id) return;
      stopPolling();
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
    },
    [mutate, stopPolling]
  );

  const handleTrendSubmitted = useCallback(
    (trend: Trend) => {
      mutate(
        (current) =>
          current
            ? { ...current, trends: [trend, ...current.trends.filter((t) => t.id !== trend.id)] }
            : current,
        { revalidate: false }
      );
      router.push(`/trend/${trend.id}`);
    },
    [mutate, router]
  );

  const handleTrendAddedFromPreview = useCallback(
    (created: Trend) => {
      mutate(
        (current) =>
          current
            ? { ...current, trends: [created, ...current.trends.filter((t) => t.id !== created.id)] }
            : current,
        { revalidate: false }
      );
    },
    [mutate]
  );

  const handleRefresh = useCallback(async () => {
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
      stopPolling();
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
  }, [refreshing, regionTab, demographic, timeWindow, stopPolling, mutate]);

  const trends = useMemo(() => data?.trends ?? [], [data?.trends]);
  const clusters = useMemo(() => data?.clusters ?? [], [data?.clusters]);

  const kpiCounts = useMemo(() => {
    let buy = 0;
    let flagged = 0;
    let gt = 0;
    for (const t of trends) {
      if (t.recommendation === "BUY") buy++;
      if (t.safety_advisory?.flagged) flagged++;
      if (t.google_trends_history && t.google_trends_history.length >= 2) gt++;
    }
    const watchValues = Object.values(watchlistMap);
    let approved = 0;
    for (const w of watchValues) {
      if (w.status === "approved") approved++;
    }
    return {
      buy,
      flagged,
      gt,
      watchlistTotal: watchValues.length,
      approved,
    };
  }, [trends, watchlistMap]);

  const {
    filtered,
    buyTrends,
    heroTrend,
    remainingBuy,
    mightBeRelevant,
    approvedShortlist,
    watchingShortlist,
  } = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const list = trends.filter((t) => {
      if (recFilter !== "ALL" && t.recommendation !== recFilter) return false;
      if (bqOnly && !(t.google_trends_history && t.google_trends_history.length >= 2)) return false;
      if (shortlistOnly && !watchlistMap[t.id]) return false;
      if (flaggedOnly && !t.safety_advisory?.flagged) return false;
      if (clusterFilter && t.cluster !== clusterFilter) return false;
      if (q && !t.name.toLowerCase().includes(q)) return false;
      return true;
    });

    const buy: Trend[] = [];
    const rest: Trend[] = [];
    const approved: Trend[] = [];
    const watching: Trend[] = [];

    for (const t of list) {
      if (t.recommendation === "BUY") buy.push(t);
      else rest.push(t);
      if (shortlistOnly) {
        if (watchlistMap[t.id]?.status === "approved") approved.push(t);
        else watching.push(t);
      }
    }

    return {
      filtered: list,
      buyTrends: buy,
      heroTrend: buy[0] ?? null,
      remainingBuy: buy.slice(1),
      mightBeRelevant: rest,
      approvedShortlist: approved,
      watchingShortlist: watching,
    };
  }, [trends, recFilter, bqOnly, shortlistOnly, flaggedOnly, clusterFilter, deferredSearch, watchlistMap]);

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

          <ToolsMenu
            refreshing={refreshing}
            onOpenCompare={handleOpenCompare}
            onOpenHistory={handleOpenHistory}
            onOpenPreview={handleOpenPreview}
          />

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
                  transition: "background-color 150ms ease, color 150ms ease",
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
                {kpiCounts.buy}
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
                {kpiCounts.watchlistTotal}
                <span style={{ fontSize: 12, fontWeight: 600, marginLeft: 8, opacity: 0.8 }}>
                  ({kpiCounts.approved} approved)
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={handleOpenCompare}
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
                {kpiCounts.flagged}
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
                {kpiCounts.gt}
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
            {approvedShortlist.length > 0 && (
              <div className={styles.section}>
                <div className={styles.sectionHeader}>
                  <span className={styles.sectionTitle}>✓ Approved for 2-Week Production Drop</span>
                  <span className={styles.sectionCount}>
                    {approvedShortlist.length}
                  </span>
                </div>
                <div className={styles.grid}>
                  {approvedShortlist.map((trend) => (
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
            {watchingShortlist.length > 0 && (
              <div className={styles.section}>
                <div className={styles.sectionHeader}>
                  <span className={styles.sectionTitle}>★ Shortlisted &amp; Watching</span>
                  <span className={styles.sectionCount}>
                    {watchingShortlist.length}
                  </span>
                </div>
                <div className={styles.grid}>
                  {watchingShortlist.map((trend) => (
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
            {heroTrend && recFilter === "ALL" && !flaggedOnly && !bqOnly && !clusterFilter && !deferredSearch && (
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
          onClose={handleCloseSubmit}
          onSuccess={handleTrendSubmitted}
        />
      )}

      {showPreview && (
        <PreviewModal
          regions={previewRegions}
          onClose={handleClosePreview}
          onRefreshStarted={handleRefreshStarted}
          onTrendAdded={handleTrendAddedFromPreview}
        />
      )}

      {showHistory && (
        <HistoryLogModal
          activeRegion={regionTab}
          onClose={handleCloseHistory}
        />
      )}

      {showCompare && (
        <MarketCompareModal
          onClose={handleCloseCompare}
        />
      )}
    </div>
  );
}
