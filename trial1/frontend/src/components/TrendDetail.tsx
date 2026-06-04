"use client";

import type { Trend } from "@/lib/types";
import RecommendationBadge from "./RecommendationBadge";
import SafetyBadge from "./SafetyBadge";
import TrajectoryChart from "./TrajectoryChart";
import styles from "./TrendDetail.module.scss";

interface Props {
  trend: Trend;
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

function fmtMomentum(n: number) {
  if (Math.abs(n) >= 1000) return (n > 0 ? "+" : "") + Math.round(n / 100) * 100 + "%+";
  return (n > 0 ? "+" : "") + round1(n) + "%";
}

export default function TrendDetail({ trend }: Props) {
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

      {trend.summary && <p className={styles.summary}>{trend.summary}</p>}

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
            data-tooltip="% change for the prior 4-week window. Compare to current to see if momentum is accelerating or fading."
          >
            Prior 4w momentum
          </span>
          <span className={styles.statValue}>{fmtMomentum(trend.slope_4w_prior)}</span>
        </div>
        <div className={styles.stat}>
          <span
            className={`${styles.statLabel} ${styles.hasTooltip}`}
            data-tooltip="Peak weekly buzz score across 13 weeks. Combines TikTok views, Instagram likes/comments, and YouTube video count."
          >
            Peak score
          </span>
          <span className={styles.statValue}>{trend.peak_value}</span>
        </div>
        <div className={styles.stat}>
          <span
            className={`${styles.statLabel} ${styles.hasTooltip}`}
            data-tooltip="Weeks since peak score. 0 = peaking now. 4+ with negative slope = REMOVE."
          >
            Weeks since peak
          </span>
          <span className={styles.statValue}>{trend.weeks_since_peak}</span>
        </div>
        <div className={styles.stat}>
          <span
            className={`${styles.statLabel} ${styles.hasTooltip}`}
            data-tooltip="Buzz score this week. Below peak = room to grow."
          >
            Current score
          </span>
          <span className={styles.statValue}>{trend.current_value}</span>
        </div>
        <div className={styles.stat}>
          <span
            className={`${styles.statLabel} ${styles.hasTooltip}`}
            data-tooltip="60% signal strength (how sharp the momentum change is) + 40% data coverage (weeks with engagement data). More data = higher confidence."
          >
            Confidence
          </span>
          <span className={styles.statValue}>{Math.round(trend.confidence * 100)}%</span>
        </div>
      </div>

      <section className={styles.section}>
        <div className={styles.chartWrap}>
          <TrajectoryChart
            trajectory={trend.trajectory}
            socialHistory={trend.social_history ?? []}
            recommendation={trend.recommendation}
            peakValue={trend.peak_value}
            weeksSincePeak={trend.weeks_since_peak}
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
