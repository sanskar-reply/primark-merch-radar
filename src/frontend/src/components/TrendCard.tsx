"use client";

import { memo, useCallback } from "react";
import Link from "next/link";
import type { Trend, WatchlistStatus } from "@/lib/types";
import RecommendationBadge from "./RecommendationBadge";
import SafetyBadge from "./SafetyBadge";
import SparkLine from "./SparkLine";
import styles from "./TrendCard.module.scss";

const REGION_FLAGS: Record<string, string> = {
  GB: "🇬🇧 UK",
  ES: "🇪🇸 ES",
  IE: "🇮🇪 IE",
  FR: "🇫🇷 FR",
  DE: "🇩🇪 DE",
  US: "🇺🇸 US",
  IT: "🇮🇹 IT",
  PL: "🇵🇱 PL",
};

const ROW1_STYLE = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 } as const;
const BADGES_STYLE = { display: "flex", alignItems: "center", gap: 6 } as const;
const TITLE_STYLE = {
  fontSize: 16,
  fontWeight: 800,
  lineHeight: 1.25,
  color: "var(--md-sys-color-on-surface)",
  wordBreak: "break-word",
} as const;
const FOOTER_STYLE = { gap: 8 } as const;
const REGION_STYLE = {
  fontSize: 11,
  fontWeight: 600,
  color: "var(--md-sys-color-on-surface-variant)",
  whiteSpace: "nowrap",
} as const;
const GT_PROOF_STYLE = {
  display: "inline-flex",
  alignItems: "center",
  gap: 5,
  fontSize: 11,
  fontWeight: 700,
  color: "#4285F4",
  whiteSpace: "nowrap",
} as const;
const YT_PROOF_STYLE = {
  display: "inline-flex",
  alignItems: "center",
  gap: 5,
  fontSize: 11,
  fontWeight: 700,
  color: "var(--md-sys-color-on-surface-variant)",
  whiteSpace: "nowrap",
} as const;
const ICON_SHRINK_STYLE = { flexShrink: 0 } as const;

const SAVE_BTN_BASE = {
  height: 24,
  padding: "0 9px",
  borderRadius: 9999,
  fontSize: 11,
  fontWeight: 700,
  cursor: "pointer",
} as const;
const SAVE_BTN_DEFAULT = {
  ...SAVE_BTN_BASE,
  border: "1px solid var(--md-sys-color-outline-variant)",
  background: "transparent",
  color: "var(--md-sys-color-on-surface-variant)",
} as const;
const SAVE_BTN_STARRED = {
  ...SAVE_BTN_BASE,
  border: "1px solid var(--md-sys-color-primary)",
  background: "var(--md-sys-color-primary-container)",
  color: "var(--md-sys-color-on-primary-container)",
} as const;
const SAVE_BTN_APPROVED = {
  ...SAVE_BTN_BASE,
  border: "1px solid var(--md-sys-color-primary)",
  background: "var(--md-ext-buy-container)",
  color: "var(--md-ext-on-buy-container)",
} as const;

interface Props {
  trend: Trend;
  watchStatus?: Exclude<WatchlistStatus, "none"> | null;
  onToggleWatch?: (trendId: string, nextStatus: WatchlistStatus) => void;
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

function GoogleLogo() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true" style={ICON_SHRINK_STYLE}>
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1C3.3 21.3 7.3 24 12 24z" />
      <path fill="#FBBC05" d="M5.3 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.3C.5 8.2 0 10 0 12s.5 3.8 1.3 5.4l4-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
    </svg>
  );
}

function YouTubeLogo() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" style={ICON_SHRINK_STYLE}>
      <path
        fill="#FF0000"
        d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8z"
      />
      <path fill="#FFFFFF" d="M9.6 15.6V8.4l6.3 3.6-6.3 3.6z" />
    </svg>
  );
}

function TrendsLogo() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true" style={ICON_SHRINK_STYLE}>
      <path fill="none" stroke="#4285F4" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" d="M3 17l6-6 4 4 8-8" />
      <path fill="none" stroke="#34A853" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" d="M15 7h6v6" />
    </svg>
  );
}

function TrendCard({ trend, watchStatus, onToggleWatch }: Props) {
  const summaryExcerpt = cleanSummary(trend.summary) || trend.why_signal || null;
  const isStarred = Boolean(watchStatus);
  const regionDisplay = (trend.regions ?? [])
    .slice(0, 2)
    .map((r) => REGION_FLAGS[r] ?? r)
    .join(" · ");

  const hasGt = Boolean(trend.google_trends_history && trend.google_trends_history.length >= 2);
  const ytTotal = (trend.social_history ?? []).reduce((acc, p) => acc + (p.youtube ?? 0), 0);

  const handleStarClick = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (!onToggleWatch) return;
      onToggleWatch(trend.id, isStarred ? "none" : "shortlisted");
    },
    [onToggleWatch, trend.id, isStarred]
  );

  const saveBtnStyle =
    watchStatus === "approved"
      ? SAVE_BTN_APPROVED
      : isStarred
        ? SAVE_BTN_STARRED
        : SAVE_BTN_DEFAULT;

  return (
    <Link
      href={`/trend/${trend.id}`}
      prefetch={false}
      className={styles.card}
      data-rec={trend.recommendation.toLowerCase()}
    >
      {/* Row 1: Action Verdict + Safety + Save Pill (leaves full width for Title below!) */}
      <div style={ROW1_STYLE}>
        <div style={BADGES_STYLE}>
          <RecommendationBadge value={trend.recommendation} />
          {trend.safety_advisory.flagged && (
            <SafetyBadge reason={trend.safety_advisory.reason} />
          )}
        </div>
        {onToggleWatch && (
          <button
            type="button"
            onClick={handleStarClick}
            title={isStarred ? "Remove from My Shortlist" : "Save to My Buying Shortlist"}
            aria-label={isStarred ? "Remove from Shortlist" : "Add to Shortlist"}
            style={saveBtnStyle}
          >
            {watchStatus === "approved" ? "✓ 2w Drop" : isStarred ? "★ Saved" : "☆ Save"}
          </button>
        )}
      </div>

      {/* Row 2: Full-width Trend Name — NEVER truncates with ... */}
      <div style={TITLE_STYLE}>
        {trend.name}
      </div>

      {summaryExcerpt && (
        <p className={styles.summary}>{summaryExcerpt}</p>
      )}

      <div className={styles.spark}>
        <SparkLine
          trajectory={trend.trajectory}
          googleTrendsHistory={trend.google_trends_history}
          socialHistory={trend.social_history}
          recommendation={trend.recommendation}
        />
      </div>

      {/* Clean Footer: Market Flags + Brand-Logo Proof */}
      <div className={styles.footer} style={FOOTER_STYLE}>
        <span style={REGION_STYLE}>
          {regionDisplay || "Global"}
        </span>

        {hasGt ? (
          <span
            title="Verified via Google Trends (BigQuery Public Dataset)"
            style={GT_PROOF_STYLE}
          >
            <GoogleLogo />
            <TrendsLogo />
            {trend.google_trends_percent_gain
              ? `+${trend.google_trends_percent_gain.toLocaleString()}%`
              : `${trend.google_trends_history!.length}w`}
          </span>
        ) : ytTotal > 0 ? (
          <span
            title={`${ytTotal} new YouTube videos mentioning "${trend.name}" uploaded across the last 13 weeks`}
            style={YT_PROOF_STYLE}
          >
            <YouTubeLogo />
            <span>{ytTotal} videos (13w)</span>
          </span>
        ) : (
          <span style={REGION_STYLE}>
            Early press signal
          </span>
        )}
      </div>
    </Link>
  );
}

export default memo(TrendCard);
