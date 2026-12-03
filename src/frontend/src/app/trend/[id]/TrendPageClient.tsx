"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { fetchTrend, fetchWatchlist, updateWatchlist } from "@/lib/api";
import type { Trend, WatchlistResponse, WatchlistStatus } from "@/lib/types";
import TrendDetail from "@/components/TrendDetail";
import DesignPanel from "@/components/DesignPanel";
import ProvenanceBadge from "@/components/ProvenanceBadge";
import RecommendationBadge from "@/components/RecommendationBadge";
import ThemeToggle from "@/components/ThemeToggle";
import styles from "./page.module.scss";

const STORE_FOOTPRINT: Record<string, { flag: string; name: string; stores: number; gdp: number; flagships: string }> = {
  GB: { flag: "🇬🇧", name: "United Kingdom", stores: 195, gdp: 51000, flagships: "London Oxford St, Stratford, Manchester, Birmingham" },
  ES: { flag: "🇪🇸", name: "Spain", stores: 65, gdp: 34000, flagships: "Madrid Gran Vía, Barcelona Plaza Cataluña, Valencia" },
  IE: { flag: "🇮🇪", name: "Ireland (Penneys)", stores: 38, gdp: 106000, flagships: "Dublin Mary St, O'Connell St, Cork" },
  US: { flag: "🇺🇸", name: "United States", stores: 29, gdp: 85000, flagships: "Brooklyn City Point, Boston, Chicago" },
  FR: { flag: "🇫🇷", name: "France", stores: 28, gdp: 46000, flagships: "Paris Créteil, Lyon Part-Dieu, Marseille" },
  DE: { flag: "🇩🇪", name: "Germany", stores: 28, gdp: 54000, flagships: "Berlin Alexanderplatz, Frankfurt Zeil, Cologne" },
  IT: { flag: "🇮🇹", name: "Italy", stores: 18, gdp: 39000, flagships: "Milan Via Torino, Rome Maximo" },
  PL: { flag: "🇵🇱", name: "Poland", stores: 7, gdp: 23000, flagships: "Warsaw Galeria Młociny, Kraków" },
};

type WorkspaceView = "overview" | "demand" | "studio";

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

function provenanceMeta(trend: Trend): { kind: "live" | "cached"; label: string } {
  if (trend.data_completeness === "dual") {
    return { kind: "live", label: "GOOGLE TRENDS + YOUTUBE (13W)" };
  }
  if (trend.data_completeness === "google_trends") {
    return { kind: "live", label: "GOOGLE TRENDS (BIGQUERY)" };
  }
  if (trend.data_completeness === "youtube") {
    return { kind: "live", label: "YOUTUBE · 13-WEEK VIDEO ACTIVITY" };
  }
  return { kind: "cached", label: "EARLY SIGNAL" };
}

export default function TrendPageClient({ id }: { id: string }) {
  const [view, setView] = useState<WorkspaceView>("overview");
  const [selectedMarket, setSelectedMarket] = useState<string | null>(null);

  const { data: trend, error, isLoading } = useSWR<Trend>(
    `trend-${id}`,
    () => fetchTrend(id),
    { revalidateOnFocus: false }
  );

  const { data: watchlist, mutate: mutateWatchlist } = useSWR<WatchlistResponse>(
    "buyer-watchlist",
    fetchWatchlist,
    { revalidateOnFocus: false }
  );

  const watchStatus = watchlist?.items?.[id]?.status ?? null;
  const badge = trend ? provenanceMeta(trend) : null;

  const setPipelineStatus = async (next: WatchlistStatus) => {
    const updated = await updateWatchlist(id, next);
    mutateWatchlist(updated, { revalidate: false });
  };

  // Interactive market rollout selection (defaults to highest-footprint active market)
  const detectedCodes = trend?.regions?.length ? trend.regions : ["GB"];
  const sortedDetected = [...detectedCodes].sort(
    (a, b) => (STORE_FOOTPRINT[b]?.stores ?? 0) - (STORE_FOOTPRINT[a]?.stores ?? 0)
  );
  const activeMarketCode = selectedMarket ?? sortedDetected[0] ?? "GB";
  const activeMarket = STORE_FOOTPRINT[activeMarketCode] ?? STORE_FOOTPRINT.GB;
  const primaryDetected = STORE_FOOTPRINT[sortedDetected[0]] ?? STORE_FOOTPRINT.GB;
  const marketChoices = Array.from(new Set([...sortedDetected, "GB", "ES", "IE", "FR", "DE", "US"])).slice(0, 6);

  const storeMultiplier = (activeMarket.stores / Math.max(primaryDetected.stores, 1)).toFixed(1);
  const isSpilloverPreview = !detectedCodes.includes(activeMarketCode);

  return (
    <div className={styles.page}>
      <header className={styles.header} style={{ justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Link href="/" className={styles.back} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span className="material-symbols-rounded" style={{ fontSize: 18 }}>arrow_back</span>
            Radar
          </Link>
          {trend && <span className={styles.breadcrumb}>{trend.name}</span>}
        </div>
        <ThemeToggle />
      </header>

      {/* Fluid Responsive Canvas (adapts across laptop, desktop & ultrawide up to 1640px) */}
      <main style={{ width: "100%", maxWidth: 1640, margin: "0 auto", padding: "clamp(16px, 2.5vw, 32px) clamp(16px, 2.5vw, 36px) 64px" }}>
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
            <Link href="/">← Back to radar</Link>
          </div>
        )}

        {trend && badge && (
          <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
            {/* Executive Decision Header */}
            <div style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 20,
              flexWrap: "wrap",
              paddingBottom: 18,
              borderBottom: "1px solid var(--md-sys-color-outline-variant)",
            }}>
              <div style={{ flex: "1 1 560px", display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <RecommendationBadge value={trend.recommendation} />
                  {trend.vertical && (
                    <span className={styles.clusterPill}>{trend.vertical}</span>
                  )}
                  <ProvenanceBadge kind={badge.kind} label={badge.label} />
                </div>
                <h1 style={{ margin: 0, fontSize: "clamp(26px, 2.4vw, 34px)", fontWeight: 800, letterSpacing: "-0.02em" }}>
                  {trend.name}
                </h1>
                {cleanSummary(trend.summary) && (
                  <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55, color: "var(--md-sys-color-on-surface-variant)", maxWidth: 880 }}>
                    {cleanSummary(trend.summary)}
                  </p>
                )}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => setPipelineStatus(watchStatus === "shortlisted" ? "none" : "shortlisted")}
                  style={{
                    height: 40,
                    padding: "0 16px",
                    borderRadius: 9999,
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: "pointer",
                    border: "1px solid var(--md-sys-color-outline)",
                    background: watchStatus === "shortlisted" ? "var(--md-sys-color-primary-container)" : "var(--md-sys-color-surface-container)",
                    color: watchStatus === "shortlisted" ? "var(--md-sys-color-on-primary-container)" : "var(--md-sys-color-on-surface)",
                  }}
                >
                  {watchStatus === "shortlisted" ? "★ In My Shortlist" : "☆ Save to Shortlist"}
                </button>
                <button
                  type="button"
                  onClick={() => setPipelineStatus(watchStatus === "approved" ? "shortlisted" : "approved")}
                  style={{
                    height: 40,
                    padding: "0 18px",
                    borderRadius: 9999,
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: "pointer",
                    border: watchStatus === "approved" ? "1.5px solid var(--md-ext-buy)" : "none",
                    background: watchStatus === "approved" ? "var(--md-ext-buy-container)" : "var(--md-sys-color-primary)",
                    color: watchStatus === "approved" ? "var(--md-ext-on-buy-container)" : "var(--md-sys-color-on-primary)",
                  }}
                >
                  {watchStatus === "approved" ? "✓ Approved for 2-Week Drop" : "Approve for 2-Week Drop"}
                </button>
              </div>
            </div>

            {/* Interactive Workspace View Switcher */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div
                role="tablist"
                aria-label="Workspace view"
                style={{
                  display: "inline-flex",
                  borderRadius: 9999,
                  background: "var(--md-sys-color-surface-container)",
                  padding: 3,
                  gap: 2,
                }}
              >
                {([
                  { id: "overview", label: "Overview Cockpit", icon: "dashboard" },
                  { id: "demand", label: "Demand Deep-Dive", icon: "show_chart" },
                  { id: "studio", label: "2-Week Merch Studio", icon: "checkroom" },
                ] as { id: WorkspaceView; label: string; icon: string }[]).map((tab) => {
                  const active = view === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setView(tab.id)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        height: 32,
                        padding: "0 14px",
                        borderRadius: 9999,
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: "pointer",
                        background: active ? "var(--md-sys-color-primary)" : "transparent",
                        color: active ? "var(--md-sys-color-on-primary)" : "var(--md-sys-color-on-surface-variant)",
                        transition: "background-color 150ms ease, color 150ms ease",
                      }}
                    >
                      <span className="material-symbols-rounded" style={{ fontSize: 16 }}>{tab.icon}</span>
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* 2-Week Production Readiness Strip */}
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 12, fontWeight: 600 }}>
                <span style={{ color: trend.data_completeness !== "insufficient" ? "var(--color-buy)" : "var(--md-sys-color-on-surface-variant)" }}>
                  {trend.data_completeness !== "insufficient" ? "✓ Verified live data" : "○ Emerging signal"}
                </span>
                <span style={{ opacity: 0.4 }}>·</span>
                <span style={{ color: trend.safety_advisory.flagged ? "var(--color-watch)" : "var(--color-buy)" }}>
                  {trend.safety_advisory.flagged ? "⚠ Licensing/safety check needed" : "✓ Brand-safe for Primark"}
                </span>
                <span style={{ opacity: 0.4 }}>·</span>
                <span style={{ color: watchStatus === "approved" ? "var(--color-buy)" : "var(--md-sys-color-on-surface-variant)" }}>
                  {watchStatus === "approved" ? "✓ In 2-Week Production Queue" : "Not yet approved for drop"}
                </span>
              </div>
            </div>

            {/* Dynamic Workspace Body */}
            {view === "demand" && (
              <div style={{ width: "100%" }}>
                <TrendDetail trend={trend} showSources />
              </div>
            )}

            {view === "studio" && (
              <div style={{ width: "100%" }}>
                <DesignPanel trendId={trend.id} trendName={trend.name} />
              </div>
            )}

            {view === "overview" && (
              <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(460px, 1fr))",
                gap: 28,
                alignItems: "start",
              }}>
                {/* Left Column: Verdict + Metrics + Interactive Timeline + Ranked Regional Hotspots */}
                <div>
                  <TrendDetail trend={trend} showSources={false} />
                </div>

                {/* Right Column: Interactive Market Rollout + 2-Week Merch Studio + Sources (balanced height, zero dead space!) */}
                <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                  {/* Interactive Where-to-Stock-First Simulator */}
                  <div style={{
                    padding: "18px 20px",
                    borderRadius: 20,
                    background: "var(--md-sys-color-surface-container)",
                    border: "1px solid var(--md-sys-color-outline-variant)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--md-sys-color-primary)" }}>
                        Where to Stock First · Interactive Market Preview
                      </span>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {marketChoices.map((code) => {
                        const info = STORE_FOOTPRINT[code];
                        if (!info) return null;
                        const active = code === activeMarketCode;
                        const isDetected = detectedCodes.includes(code);
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => setSelectedMarket(code)}
                            style={{
                              height: 28,
                              padding: "0 10px",
                              borderRadius: 9999,
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: "pointer",
                              border: active ? "1px solid var(--md-sys-color-primary)" : "1px solid var(--md-sys-color-outline-variant)",
                              background: active ? "var(--md-sys-color-primary-container)" : "var(--md-sys-color-surface)",
                              color: active ? "var(--md-sys-color-on-primary-container)" : "var(--md-sys-color-on-surface)",
                            }}
                          >
                            {info.flag} {code}{isDetected ? " •" : ""}
                          </button>
                        );
                      })}
                    </div>

                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
                      <div style={{ fontSize: 17, fontWeight: 800 }}>
                        {activeMarket.flag} {activeMarket.name} ({activeMarket.stores} stores)
                      </div>
                      <span style={{ fontSize: 12, fontFamily: "JetBrains Mono, monospace", fontWeight: 700, color: "var(--md-sys-color-primary)" }}>
                        GDP/cap ${(activeMarket.gdp / 1000).toFixed(0)}k
                      </span>
                    </div>

                    <div style={{ fontSize: 13, color: "var(--md-sys-color-on-surface-variant)" }}>
                      <strong>Flagship launch stores:</strong> {activeMarket.flagships}
                    </div>

                    {isSpilloverPreview && (
                      <div style={{
                        padding: "10px 12px",
                        borderRadius: 12,
                        background: "var(--md-ext-buy-container)",
                        color: "var(--md-ext-on-buy-container)",
                        fontSize: 12,
                        lineHeight: 1.45,
                        fontWeight: 600,
                      }}>
                        Spillover Play: Signal detected in {primaryDetected.name} ({primaryDetected.stores} stores). Testing a 2-week drop in {activeMarket.name} ({activeMarket.stores} stores) gives {storeMultiplier}× store footprint reach.
                      </div>
                    )}
                  </div>

                  <DesignPanel trendId={trend.id} trendName={trend.name} />

                  {/* Grounded Evidence Cards neatly balanced in Right Column */}
                  {trend.evidence && trend.evidence.length > 0 && (
                    <div style={{
                      padding: "18px 20px",
                      borderRadius: 20,
                      background: "var(--md-sys-color-surface-container)",
                      border: "1px solid var(--md-sys-color-outline-variant)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 12,
                    }}>
                      <div style={{ fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--md-sys-color-on-surface-variant)" }}>
                        Data Sources &amp; Verification
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
                        {trend.evidence.map((ev, i) => (
                          <div
                            key={i}
                            style={{
                              padding: "12px 14px",
                              borderRadius: 14,
                              background: "var(--md-sys-color-surface)",
                              display: "flex",
                              flexDirection: "column",
                              gap: 4,
                            }}
                          >
                            <div style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--md-sys-color-primary)" }}>
                              {ev.source}
                            </div>
                            <div style={{ fontSize: 14, fontWeight: 800, fontFamily: "JetBrains Mono, monospace" }}>
                              {ev.metric}
                            </div>
                            <div style={{ fontSize: 12, color: "var(--md-sys-color-on-surface-variant)", lineHeight: 1.45 }}>
                              {ev.detail}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
