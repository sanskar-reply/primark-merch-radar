"use client";

import { Area, AreaChart, ResponsiveContainer } from "recharts";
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

export default function SparkLine({
  googleTrendsHistory = [],
  socialHistory,
  recommendation,
}: Props) {
  const color = COLORS[recommendation];

  const hasGt = googleTrendsHistory.length >= 2 && googleTrendsHistory.some((p) => p.score > 0);
  const hasYt = socialHistory.length >= 2 && socialHistory.some((p) => p.youtube > 0);

  const chartData = hasGt
    ? googleTrendsHistory.slice(-13)
    : hasYt
      ? socialHistory.slice(-13).map((p) => ({ week: p.week, score: p.youtube }))
      : [];

  if (chartData.length < 2) {
    return (
      <div style={{
        height: 40,
        display: "flex",
        alignItems: "center",
        fontSize: 11,
        color: "var(--md-sys-color-on-surface-variant)",
        opacity: 0.75,
      }}>
        Emerging · insufficient history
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
