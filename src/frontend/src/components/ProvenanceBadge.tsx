import styles from "./ProvenanceBadge.module.scss";

export type ProvenanceKind = "live" | "ai" | "cached" | "fallback";

interface Props {
  kind: ProvenanceKind;
  label?: string;
  title?: string;
}

const CONFIG: Record<ProvenanceKind, { icon: string; defaultLabel: string }> = {
  live: { icon: "sensors", defaultLabel: "LIVE" },
  ai: { icon: "auto_awesome", defaultLabel: "GEMINI AI" },
  cached: { icon: "database", defaultLabel: "CACHED" },
  fallback: { icon: "info", defaultLabel: "TEMPLATE" },
};

export default function ProvenanceBadge({ kind, label, title }: Props) {
  const cfg = CONFIG[kind];
  return (
    <span className={`${styles.chip} ${styles[kind]}`} title={title}>
      <span className={`material-symbols-rounded ${styles.icon}`}>{cfg.icon}</span>
      <span>{label ?? cfg.defaultLabel}</span>
    </span>
  );
}
