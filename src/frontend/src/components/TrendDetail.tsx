"use client";

import type { Trend } from "@/lib/types";
import SafetyBadge from "./SafetyBadge";
import TrajectoryChart from "./TrajectoryChart";
import styles from "./TrendDetail.module.scss";

interface Props {
  trend: Trend;
  showSources?: boolean;
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

function fmtMomentum(n: number) {
  if (Math.abs(n) >= 1000) return (n > 0 ? "+" : "") + Math.round(n / 100) * 100 + "%+";
  return (n > 0 ? "+" : "") + round1(n) + "%";
}

function defaultWhySignal(trend: Trend): string {
  if (trend.why_signal) return trend.why_signal;
  if (trend.data_completeness === "insufficient") {
    return "Early cultural signal — awaiting 2+ weeks of search or video history before recommending a 2-week production drop.";
  }
  if (trend.recommendation === "BUY") {
    return `Ready for 2-week drop: demand grew ${fmtMomentum(trend.slope_4w)} over the last 4 weeks with headroom before peak.`;
  }
  if (trend.recommendation === "REMOVE") {
    return `Past peak (${trend.weeks_since_peak}w ago) and cooling (${fmtMomentum(trend.slope_4w)}) — avoid committing new stock.`;
  }
  return `Monitoring closely: demand is currently steady (${fmtMomentum(trend.slope_4w)} over 4 weeks) — save to Shortlist if aligned with upcoming drops.`;
}

export default function TrendDetail({ trend, showSources = true }: Props) {
  const hasRealData = trend.data_completeness !== "insufficient";
  const verdictBg =
    trend.recommendation === "BUY"
      ? "var(--md-ext-buy-container)"
      : trend.recommendation === "REMOVE"
        ? "rgba(217, 48, 37, 0.14)"
        : "var(--md-sys-color-surface-container)";
  const verdictFg =
    trend.recommendation === "BUY"
      ? "var(--md-ext-on-buy-container)"
      : "var(--md-sys-color-on-surface)";

  return (
    <div className={styles.container}>
      {/* Plain-English Verdict Explanation Banner */}
      <div
        style={{
          padding: "14px 18px",
          borderRadius: 16,
          background: verdictBg,
          color: verdictFg,
          display: "flex",
          flexDirection: "column",
          gap: 4,
        }}
      >
        <div style={{ fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em", opacity: 0.8 }}>
          Why Watch.it Recommends {trend.recommendation === "BUY" ? "BUY NOW" : trend.recommendation === "REMOVE" ? "PASS" : "MONITOR"}
        </div>
        <div style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.45 }}>
          {defaultWhySignal(trend)}
        </div>
      </div>

      {trend.safety_advisory.flagged && trend.safety_advisory.reason && (
        <div className={styles.advisoryBanner} style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <SafetyBadge reason={trend.safety_advisory.reason} />
          <span><strong>Brand Safety Advisory:</strong> {trend.safety_advisory.reason}</span>
        </div>
      )}

      {/* Key Metrics with explicit visible ⓘ info icons */}
      <div className={styles.statsGrid}>
        <div className={styles.stat}>
          <span
            className={`${styles.statLabel} ${styles.hasTooltip}`}
            data-tooltip="% change in weekly Google Search interest + YouTube videos about this topic (last 4 weeks vs prior 4 weeks). Above +20% with room below peak = BUY NOW."
            style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
          >
            <span>4-week growth</span>
            <span className="material-symbols-rounded" style={{ fontSize: 14, opacity: 0.7 }} aria-hidden="true">info</span>
          </span>
          <span className={styles.statValue} style={{ color: hasRealData ? (trend.slope_4w > 0 ? "var(--color-buy)" : trend.slope_4w < 0 ? "var(--color-remove)" : undefined) : undefined }}>
            {hasRealData ? fmtMomentum(trend.slope_4w) : "—"}
          </span>
        </div>
        <div className={styles.stat}>
          <span
            className={`${styles.statLabel} ${styles.hasTooltip}`}
            data-tooltip="This week's demand score vs the 13-week peak. Below 90% of peak means there is still room to grow during Primark's 2-week production window."
            style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
          >
            <span>Current vs peak</span>
            <span className="material-symbols-rounded" style={{ fontSize: 14, opacity: 0.7 }} aria-hidden="true">info</span>
          </span>
          <span className={styles.statValue}>
            {hasRealData ? `${trend.current_value.toLocaleString()} / ${trend.peak_value.toLocaleString()}` : "—"}
          </span>
        </div>
        <div className={styles.stat}>
          <span
            className={`${styles.statLabel} ${styles.hasTooltip}`}
            data-tooltip="How many weeks ago this trend reached its highest point over the last 13 weeks. Peaks 4+ weeks ago with falling demand signal PASS."
            style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
          >
            <span>Peak timing</span>
            <span className="material-symbols-rounded" style={{ fontSize: 14, opacity: 0.7 }} aria-hidden="true">info</span>
          </span>
          <span className={styles.statValue}>
            {hasRealData ? (trend.weeks_since_peak === 0 ? "At peak now" : `${trend.weeks_since_peak}w ago`) : "—"}
          </span>
        </div>
      </div>

      {/* Real Demand Timeline */}
      <section className={styles.section}>
        <div className={styles.chartWrap}>
          <TrajectoryChart
            trajectory={trend.trajectory}
            googleTrendsHistory={trend.google_trends_history ?? []}
            socialHistory={trend.social_history ?? []}
            recommendation={trend.recommendation}
            peakValue={trend.peak_value}
            weeksSincePeak={trend.weeks_since_peak}
          />
        </div>
      </section>

      {/* Ranked Regional Hotspots (differentiated by Rank + % Surge + Active Weeks, not identical 100 bars!) */}
      {trend.subregion_interest && trend.subregion_interest.length > 0 && (
        <section className={styles.section}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
            <h2 className={styles.sectionTitle} style={{ margin: 0 }}>Regional Hotspots (Google Trends)</h2>
            <span style={{ fontSize: 11, color: "var(--md-sys-color-on-surface-variant)" }}>
              Ranked by local chart position &amp; search surge (each region peaks at 100 independently)
            </span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>
            {trend.subregion_interest.map((sr, idx) => (
              <div
                key={`${sr.country}-${sr.region}`}
                style={{
                  padding: "12px 14px",
                  borderRadius: 14,
                  background: "var(--md-sys-color-surface-container)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {idx + 1}. {sr.region}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--md-sys-color-on-surface-variant)" }}>
                    {sr.country}
                    {sr.weeks_active && sr.weeks_active > 1 ? ` · ${sr.weeks_active}w active` : " · spiking this week"}
                  </div>
                </div>
                <div style={{ textAlign: "right", flexShrink: 0, fontFamily: "JetBrains Mono, monospace" }}>
                  {sr.rank ? (
                    <div style={{ fontSize: 12, fontWeight: 800, color: "#4285F4" }}>Rank #{sr.rank}</div>
                  ) : (
                    <div style={{ fontSize: 12, fontWeight: 800, color: "#4285F4" }}>{sr.score}/100</div>
                  )}
                  {sr.percent_gain && (
                    <div style={{ fontSize: 11, fontWeight: 700, color: "var(--color-buy)" }}>
                      +{sr.percent_gain.toLocaleString()}%
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Grounded Evidence Cards (can be moved to right rail in Bento Overview) */}
      {showSources && trend.evidence && trend.evidence.length > 0 && (
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Data Sources &amp; Verification</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
            {trend.evidence.map((ev, i) => (
              <div
                key={i}
                style={{
                  padding: "14px 16px",
                  borderRadius: 16,
                  background: "var(--md-sys-color-surface-container)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--md-sys-color-primary)" }}>
                  {ev.source}
                </div>
                <div style={{ fontSize: 15, fontWeight: 800, color: "var(--md-sys-color-on-surface)", fontFamily: "JetBrains Mono, monospace" }}>
                  {ev.metric}
                </div>
                <div style={{ fontSize: 12, color: "var(--md-sys-color-on-surface-variant)", lineHeight: 1.45 }}>
                  {ev.detail}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
