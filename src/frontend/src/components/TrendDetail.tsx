"use client";

import type { Trend } from "@/lib/types";
import RecommendationBadge from "./RecommendationBadge";
import SafetyBadge from "./SafetyBadge";
import TrajectoryChart from "./TrajectoryChart";
import styles from "./TrendDetail.module.scss";

interface Props {
  trend: Trend;
  onBackfill?: () => void;
  backfilling?: boolean;
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

function fmtMomentum(n: number) {
  if (Math.abs(n) >= 1000) return (n > 0 ? "+" : "") + Math.round(n / 100) * 100 + "%+";
  return (n > 0 ? "+" : "") + round1(n) + "%";
}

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

export default function TrendDetail({ trend, onBackfill, backfilling }: Props) {
  const summaryText = cleanSummary(trend.summary);
  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.titleRow}>
          <h1 className={styles.name}>{trend.name}</h1>
          {trend.safety_advisory.flagged && (
            <SafetyBadge reason={trend.safety_advisory.reason} />
          )}
        </div>
        <RecommendationBadge value={trend.recommendation} />
      </div>

      {trend.safety_advisory.flagged && trend.safety_advisory.reason && (
        <div className={styles.advisoryBanner}>
          <strong>Advisory:</strong> {trend.safety_advisory.reason}
        </div>
      )}

      {trend.top_post && (
        <a
          href={trend.top_post.url}
          target="_blank"
          rel="noopener noreferrer"
          className={styles.topPost}
        >
          {trend.top_post.image_url && (
            <img
              src={trend.top_post.image_url}
              alt="Top post"
              className={styles.topPostImage}
            />
          )}
          <div className={styles.topPostMeta}>
            <span className={styles.topPostSource}>Top Instagram post</span>
            {trend.top_post.caption && (
              <p className={styles.topPostCaption}>{trend.top_post.caption}</p>
            )}
            <span className={styles.topPostLikes}>
              ♥ {trend.top_post.likes_count.toLocaleString()} likes
            </span>
          </div>
        </a>
      )}

      {summaryText && <p className={styles.summary}>{summaryText}</p>}

      <div className={styles.statsGrid}>
        <div className={styles.stat}>
          <span
            className={`${styles.statLabel} ${styles.hasTooltip}`}
            data-tooltip="% change in avg weekly engagement (last 4w vs prior 4w). Above +20% = BUY signal."
          >
            4-week momentum
          </span>
          <span className={styles.statValue} style={{ color: trend.slope_4w > 0 ? "var(--color-buy)" : trend.slope_4w < 0 ? "var(--color-remove)" : undefined }}>
            {fmtMomentum(trend.slope_4w)}
          </span>
        </div>
        <div className={styles.stat}>
          <span
            className={`${styles.statLabel} ${styles.hasTooltip}`}
            data-tooltip="Buzz score this week. Below peak = room to grow."
          >
            Current score
          </span>
          <span className={styles.statValue}>{trend.current_value.toLocaleString()}</span>
        </div>
        <div className={styles.stat}>
          <span
            className={`${styles.statLabel} ${styles.hasTooltip}`}
            data-tooltip="Peak weekly buzz score across 13 weeks. Combines TikTok views, Instagram likes/comments, and YouTube video count."
          >
            Peak score
          </span>
          <span className={styles.statValue}>{trend.peak_value.toLocaleString()}</span>
        </div>
      </div>

      {trend.evidence && trend.evidence.length > 0 && (
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Grounded Evidence &amp; Source Citations</h2>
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

      <section className={styles.section}>
        <div className={styles.chartWrap}>
          <TrajectoryChart
            trajectory={trend.trajectory}
            socialHistory={trend.social_history ?? []}
            recommendation={trend.recommendation}
            peakValue={trend.peak_value}
            weeksSincePeak={trend.weeks_since_peak}
            onBackfill={onBackfill}
            backfilling={backfilling}
          />
        </div>
      </section>

      {(trend.related_queries_rising.length > 0 || trend.related_queries_top.length > 0) && (
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>What People Are Searching</h2>
          <div className={styles.queryCols}>
            {trend.related_queries_rising.length > 0 && (
              <div>
                <h3 className={styles.querySubTitle}>Rising searches</h3>
                <div className={styles.queryTags}>
                  {trend.related_queries_rising.map((q) => (
                    <a
                      key={q}
                      href={`https://www.google.com/search?q=${encodeURIComponent(q)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`${styles.queryTag} ${styles.rising}`}
                    >{q}</a>
                  ))}
                </div>
              </div>
            )}
            {trend.related_queries_top.length > 0 && (
              <div>
                <h3 className={styles.querySubTitle}>Top searches</h3>
                <div className={styles.queryTags}>
                  {trend.related_queries_top.map((q) => (
                    <a
                      key={q}
                      href={`https://www.google.com/search?q=${encodeURIComponent(q)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.queryTag}
                    >{q}</a>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
