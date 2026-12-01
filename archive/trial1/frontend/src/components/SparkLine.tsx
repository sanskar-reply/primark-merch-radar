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

  return (
    <ResponsiveContainer width="100%" height={40}>
      <AreaChart data={chartData} margin={{ top: 2, right: 0, bottom: 2, left: 0 }}>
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
          strokeWidth={1.5}
          fill={`url(#spark-${recommendation})`}
          dot={false}
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
