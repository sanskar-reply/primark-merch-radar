import Link from "next/link";
import type { Trend } from "@/lib/types";
import RecommendationBadge from "./RecommendationBadge";
import SafetyBadge from "./SafetyBadge";
import SparkLine from "./SparkLine";
import styles from "./TrendCard.module.scss";

const SOURCE_DOTS: Record<string, string> = {
  google_trends: "#01abdd",
  youtube: "#e8384f",
  x: "#1a2030",
  tiktok: "#1a2030",
  instagram: "#f5a623",
};

const STALE_DAYS = 7;

function daysSince(iso: string): number | null {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  return Math.floor(ms / 86400000);
}

interface Props {
  trend: Trend;
}

function cleanSummary(raw: string | null | undefined): string | null {
  if (!raw) return null;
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

export default function TrendCard({ trend }: Props) {
  const daysMissing = daysSince(trend.last_seen_at);
  const isStale = daysMissing !== null && daysMissing >= STALE_DAYS;
  const summaryExcerpt = cleanSummary(trend.summary);

  return (
    <Link
      href={`/trend/${trend.id}`}
      className={`${styles.card} ${isStale ? styles.stale : ""}`}
      data-rec={isStale ? "stale" : trend.recommendation.toLowerCase()}
    >
      <div className={styles.header}>
        <div className={styles.titleRow}>
          <span className={styles.name}>{trend.name}</span>
          {trend.safety_advisory.flagged && (
            <SafetyBadge reason={trend.safety_advisory.reason} />
          )}
        </div>
        {isStale ? (
          <span className={styles.staleBadge}>Fading</span>
        ) : (
          <RecommendationBadge value={trend.recommendation} />
        )}
      </div>

      {summaryExcerpt && (
        <p className={styles.summary}>{summaryExcerpt}</p>
      )}

      <div className={styles.spark}>
        <SparkLine
          trajectory={trend.trajectory}
          socialHistory={trend.social_history}
          recommendation={trend.recommendation}
        />
      </div>

      <div className={styles.footer}>
        {trend.cluster && (
          <span className={styles.cluster}>{trend.cluster}</span>
        )}
        <div className={styles.footerRight}>
          {isStale && daysMissing !== null && (
            <span className={styles.staleLabel}>Not seen {daysMissing}d</span>
          )}
          <div className={styles.sources}>
            {trend.sources.slice(0, 5).map((src) => (
              <span
                key={src}
                className={styles.sourceDot}
                title={src.replace("_", " ")}
                style={{ background: SOURCE_DOTS[src] ?? "#8a9aaa" }}
              />
            ))}
          </div>
        </div>
      </div>
    </Link>
  );
}
