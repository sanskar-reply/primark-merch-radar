import type { Recommendation } from "@/lib/types";
import styles from "./RecommendationBadge.module.scss";

interface Props {
  value: Recommendation;
}

const LABELS: Record<Recommendation, { icon: string; text: string }> = {
  BUY: { icon: "▲", text: "BUY NOW" },
  WATCH: { icon: "●", text: "MONITOR" },
  REMOVE: { icon: "▼", text: "PASS" },
};

export default function RecommendationBadge({ value }: Props) {
  const meta = LABELS[value] ?? { icon: "●", text: value };
  return (
    <span className={`${styles.badge} ${styles[value.toLowerCase()]}`}>
      <span className={styles.icon}>{meta.icon}</span>
      {meta.text}
    </span>
  );
}
