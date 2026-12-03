"use client";

import { memo, useId, useMemo } from "react";
import type { Recommendation, SocialWeekPoint, TrajectoryPoint } from "@/lib/types";

interface Props {
  trajectory: TrajectoryPoint[];
  googleTrendsHistory?: TrajectoryPoint[];
  socialHistory: SocialWeekPoint[];
  recommendation: Recommendation;
}

const COLORS: Record<Recommendation, string> = {
  BUY: "var(--color-buy)",
  WATCH: "var(--color-watch)",
  REMOVE: "var(--color-remove)",
};

const EMPTY_STYLE = {
  height: 40,
  display: "flex",
  alignItems: "center",
  fontSize: 11,
  color: "var(--md-sys-color-on-surface-variant)",
  opacity: 0.75,
} as const;

const SVG_STYLE = {
  display: "block",
  width: "100%",
  height: 40,
  overflow: "visible",
} as const;

const VB_W = 120;
const VB_H = 40;
const PAD_X = 2;
const PAD_TOP = 4;
const PAD_BOTTOM = 2;

function buildSparkPaths(values: number[]): { line: string; area: string } {
  const n = values.length;
  if (n < 2) return { line: "", area: "" };

  let min = values[0];
  let max = values[0];
  for (let i = 1; i < n; i++) {
    if (values[i] < min) min = values[i];
    if (values[i] > max) max = values[i];
  }

  const usableW = VB_W - PAD_X * 2;
  const usableH = VB_H - PAD_TOP - PAD_BOTTOM;
  const span = max - min;

  const pts: { x: number; y: number }[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const x = PAD_X + (i / (n - 1)) * usableW;
    const norm = span > 0 ? (values[i] - min) / span : 0.5;
    const y = PAD_TOP + (1 - norm) * usableH;
    pts[i] = { x, y };
  }

  let line = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(n - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = Math.max(PAD_TOP, Math.min(VB_H - PAD_BOTTOM, p1.y + (p2.y - p0.y) / 6));
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = Math.max(PAD_TOP, Math.min(VB_H - PAD_BOTTOM, p2.y - (p3.y - p1.y) / 6));

    line += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }

  const bottomY = (VB_H - PAD_BOTTOM).toFixed(1);
  const area = `${line} L ${pts[n - 1].x.toFixed(1)} ${bottomY} L ${pts[0].x.toFixed(1)} ${bottomY} Z`;
  return { line, area };
}

function SparkLine({
  googleTrendsHistory = [],
  socialHistory,
  recommendation,
}: Props) {
  const rawId = useId();
  const gradId = `spark-${rawId.replace(/:/g, "")}`;
  const color = COLORS[recommendation];

  const paths = useMemo(() => {
    const hasGt = googleTrendsHistory.length >= 2 && googleTrendsHistory.some((p) => p.score > 0);
    const hasYt = !hasGt && socialHistory.length >= 2 && socialHistory.some((p) => p.youtube > 0);

    const values = hasGt
      ? googleTrendsHistory.slice(-13).map((p) => p.score)
      : hasYt
        ? socialHistory.slice(-13).map((p) => p.youtube)
        : [];

    if (values.length < 2) return null;
    return buildSparkPaths(values);
  }, [googleTrendsHistory, socialHistory]);

  if (!paths) {
    return <div style={EMPTY_STYLE}>Emerging · insufficient history</div>;
  }

  return (
    <svg
      viewBox={`0 0 ${VB_W} ${VB_H}`}
      preserveAspectRatio="none"
      style={SVG_STYLE}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="5%" stopColor={color} stopOpacity={0.3} />
          <stop offset="95%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={paths.area} fill={`url(#${gradId})`} />
      <path
        d={paths.line}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export default memo(SparkLine);
