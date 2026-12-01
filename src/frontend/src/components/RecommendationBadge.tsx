import type { Recommendation } from "@/lib/types";
import styles from "./RecommendationBadge.module.scss";

interface Props {
  value: Recommendation;
}

const ICONS: Record<Recommendation, string> = {
  BUY: "▲",
  WATCH: "→",
  REMOVE: "▼",
};

export default function RecommendationBadge({ value }: Props) {
  return (
    <span className={`${styles.badge} ${styles[value.toLowerCase()]}`}>
      <span className={styles.icon}>{ICONS[value]}</span>
      {value}
    </span>
  );
}
