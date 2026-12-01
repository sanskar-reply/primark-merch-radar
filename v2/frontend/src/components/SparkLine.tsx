"use client";

import { Area, AreaChart, ResponsiveContainer } from "recharts";
import type { Recommendation, SocialWeekPoint, TrajectoryPoint } from "@/lib/types";

interface Props {
  trajectory: TrajectoryPoint[];
  socialHistory: SocialWeekPoint[];
  recommendation: Recommendation;
}

const COLORS: Record<Recommendation, string> = {
  BUY: "var(--color-buy)",
  WATCH: "var(--color-watch)",
  REMOVE: "var(--color-remove)",
};

function totalEngagement(p: SocialWeekPoint): number {
  return (
    p.instagram_likes * 2 +
    p.instagram_comments * 5 +
    p.tiktok_views * 0.01 +
    p.tiktok_likes +
    p.tiktok_comments * 3 +
    p.youtube * 10
  );
}

export default function SparkLine({ trajectory, socialHistory, recommendation }: Props) {
  const color = COLORS[recommendation];

  const hasSocial = socialHistory.some((p) => totalEngagement(p) > 0);
  const chartData = hasSocial
    ? socialHistory.slice(-12).map((p) => ({ week: p.week, score: totalEngagement(p) }))
    : trajectory.slice(-12);

  // Avoid rendering a broken 1-point Recharts half-dot when only a single snapshot exists
  if (chartData.length < 2) {
    const score = Math.max(0, Math.min(100, chartData[0]?.score ?? 0));
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: "6px 4px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "var(--md-sys-color-on-surface-variant)" }}>
          <span>Signal strength</span>
          <span style={{ fontFamily: "JetBrains Mono, monospace", fontWeight: 600, color: "var(--md-sys-color-on-surface)" }}>
            {score}/100
          </span>
        </div>
        <div
          style={{
            height: 6,
            width: "100%",
            borderRadius: 9999,
            background: "var(--md-sys-color-surface-container-highest)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${Math.max(8, score)}%`,
              borderRadius: 9999,
              background: color,
              transition: "width 250ms ease",
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={40}>
      <AreaChart data={chartData} margin={{ top: 4, right: 2, bottom: 2, left: 2 }}>
        <defs>
          <linearGradient id={`spark-${recommendation}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={color} stopOpacity={0.3} />
            <stop offset="95%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area
          type="monotone"
          dataKey="score"
          stroke={color}
          strokeWidth={2}
          fill={`url(#spark-${recommendation})`}
          dot={false}
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
