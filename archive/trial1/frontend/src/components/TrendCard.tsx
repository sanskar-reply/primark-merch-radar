import Link from "next/link";
import type { Trend } from "@/lib/types";
import RecommendationBadge from "./RecommendationBadge";
import SafetyBadge from "./SafetyBadge";
import SparkLine from "./SparkLine";
import styles from "./TrendCard.module.scss";

const SOURCE_ICONS: Record<string, string> = {
  google_trends: "G",
  youtube: "YT",
  x: "𝕏",
  tiktok: "TT",
  instagram: "IG",
};

interface Props {
  trend: Trend;
}

export default function TrendCard({ trend }: Props) {
  return (
    <Link href={`/trend/${trend.id}`} className={styles.card} data-rec={trend.recommendation.toLowerCase()}>
      <div className={styles.header}>
        <div className={styles.titleRow}>
          <span className={styles.name}>{trend.name}</span>
          {trend.safety_advisory.flagged && (
            <SafetyBadge reason={trend.safety_advisory.reason} />
          )}
        </div>
        <RecommendationBadge value={trend.recommendation} />
      </div>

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
        <div className={styles.sources}>
          {trend.sources.slice(0, 4).map((src) => (
            <span key={src} className={styles.sourceChip} title={src}>
              {SOURCE_ICONS[src] ?? src}
            </span>
          ))}
        </div>
      </div>
    </Link>
  );
}
