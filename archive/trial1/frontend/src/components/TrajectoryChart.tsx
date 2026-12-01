"use client";

import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Recommendation, SocialWeekPoint, TrajectoryPoint } from "@/lib/types";

interface Props {
  trajectory: TrajectoryPoint[];
  socialHistory: SocialWeekPoint[];
  recommendation: Recommendation;
  peakValue: number;
  weeksSincePeak: number;
}

const COLORS: Record<Recommendation, string> = {
  BUY: "var(--color-buy)",
  WATCH: "var(--color-watch)",
  REMOVE: "var(--color-remove)",
};

const SOURCE_COLORS = {
  instagram: "#E1306C",
  youtube: "#FF0000",
  tiktok: "#69C9D0",
};

function formatWeek(week: string): string {
  const d = new Date(week);
  return d.toLocaleDateString("en-GB", { month: "short", day: "numeric" });
}

function formatCount(value: number): string {
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return String(value);
}

export default function TrajectoryChart({
  trajectory,
  socialHistory,
  recommendation,
  peakValue,
  weeksSincePeak,
}: Props) {
  const color = COLORS[recommendation];
  const hasSocialData = socialHistory.length > 1 &&
    socialHistory.some(p => p.instagram + p.youtube + p.tiktok > 0);

  if (hasSocialData) {
    const maxVal = Math.max(...socialHistory.map(p => p.instagram + p.youtube + p.tiktok), 1);
    const yMax = Math.ceil(maxVal * 1.2);

    const tickIndices = Array.from({ length: socialHistory.length }, (_, i) => i)
      .filter(i => i % 4 === 0);
    const ticks = tickIndices.map(i => socialHistory[i]?.week).filter(Boolean);

    return (
      <div>
        <p style={{
          fontSize: 11, fontWeight: 700, letterSpacing: "0.08em",
          color: "var(--color-text-secondary)", marginBottom: 12,
        }}>
          3-MONTH SOCIAL VOLUME
        </p>
        <ResponsiveContainer width="100%" height={240}>
          <ComposedChart data={socialHistory} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
            <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="week"
              ticks={ticks}
              tickFormatter={formatWeek}
              tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              domain={[0, yMax]}
              tickFormatter={formatCount}
              tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={36}
            />
            <Tooltip
              contentStyle={{
                background: "var(--color-surface-raised)",
                border: "1px solid var(--color-border)",
                borderRadius: 8,
                fontSize: 12,
              }}
              labelFormatter={(label) => `Week of ${formatWeek(label as string)}`}
              formatter={(value, name) => [
                `${(value as number).toLocaleString()} posts`,
                name as string,
              ]}
            />
            <Legend
              wrapperStyle={{ fontSize: 12, paddingTop: 8 }}
              formatter={(value) =>
                value.charAt(0).toUpperCase() + value.slice(1)
              }
            />
            <Bar dataKey="instagram" stackId="a" fill={SOURCE_COLORS.instagram} radius={[0, 0, 0, 0]} />
            <Bar dataKey="tiktok" stackId="a" fill={SOURCE_COLORS.tiktok} radius={[0, 0, 0, 0]} />
            <Bar dataKey="youtube" stackId="a" fill={SOURCE_COLORS.youtube} radius={[2, 2, 0, 0]} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // Fall back to signal trajectory area chart
  const data = trajectory;
  const peakIdx = data.length - 1 - weeksSincePeak;
  const peakWeek = data[peakIdx]?.week;
  const fourWeeksAgoWeek = data[data.length - 4]?.week;
  const tickIndices = Array.from({ length: data.length }, (_, i) => i).filter(i => i % 4 === 0);
  const ticks = tickIndices.map(i => data[i]?.week).filter(Boolean);

  return (
    <div>
      <p style={{
        fontSize: 11, fontWeight: 700, letterSpacing: "0.08em",
        color: "var(--color-text-secondary)", marginBottom: 12,
      }}>
        SIGNAL TRAJECTORY
      </p>
      <ResponsiveContainer width="100%" height={240}>
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
          <defs>
            <linearGradient id={`traj-${recommendation}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={color} stopOpacity={0.25} />
              <stop offset="95%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="week"
            ticks={ticks}
            tickFormatter={formatWeek}
            tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            domain={[0, 100]}
            tick={{ fill: "var(--color-text-secondary)", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={28}
          />
          <Tooltip
            contentStyle={{
              background: "var(--color-surface-raised)",
              border: "1px solid var(--color-border)",
              borderRadius: 8,
              fontSize: 12,
            }}
            labelFormatter={(label) => `Week of ${formatWeek(label as string)}`}
            formatter={(value) => [value as number, "Signal"]}
          />
          {peakWeek && (
            <ReferenceLine
              x={peakWeek}
              stroke={color}
              strokeDasharray="4 2"
              strokeOpacity={0.5}
              label={{ value: "Peak", fill: color, fontSize: 10, position: "top" }}
            />
          )}
          {fourWeeksAgoWeek && (
            <ReferenceLine
              x={fourWeeksAgoWeek}
              stroke="var(--color-text-muted)"
              strokeDasharray="2 3"
              strokeOpacity={0.4}
              label={{ value: "4w ago", fill: "var(--color-text-muted)", fontSize: 10, position: "top" }}
            />
          )}
          <Area
            type="monotone"
            dataKey="score"
            stroke={color}
            strokeWidth={2}
            fill={`url(#traj-${recommendation})`}
            dot={false}
            activeDot={{ r: 4, fill: color, strokeWidth: 0 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
