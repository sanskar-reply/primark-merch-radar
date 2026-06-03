"use client";

import { Area, AreaChart, ResponsiveContainer } from "recharts";
import type { Recommendation, TrajectoryPoint } from "@/lib/types";

interface Props {
  data: TrajectoryPoint[];
  recommendation: Recommendation;
}

const COLORS: Record<Recommendation, string> = {
  BUY: "var(--color-buy)",
  WATCH: "var(--color-watch)",
  REMOVE: "var(--color-remove)",
};

export default function SparkLine({ data, recommendation }: Props) {
  const color = COLORS[recommendation];
  const last12 = data.slice(-12);

  return (
    <ResponsiveContainer width="100%" height={40}>
      <AreaChart data={last12} margin={{ top: 2, right: 0, bottom: 2, left: 0 }}>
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
