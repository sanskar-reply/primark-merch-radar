"use client";

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Recommendation, TrajectoryPoint } from "@/lib/types";

interface BenchmarkSeries {
  name: string;
  data: TrajectoryPoint[];
}

interface Props {
  artist: string;
  artistData: TrajectoryPoint[];
  recommendation: Recommendation;
  benchmarks: BenchmarkSeries[];
}

const BENCHMARK_COLORS = ["#6b7280", "#4b5563", "#374151"];

function mergeToWeekMap(series: BenchmarkSeries[]): Record<string, Record<string, number>> {
  const map: Record<string, Record<string, number>> = {};
  for (const s of series) {
    for (const point of s.data) {
      map[point.week] ??= {};
      map[point.week][s.name] = point.score;
    }
  }
  return map;
}

export default function BenchmarkChart({ artist, artistData, recommendation, benchmarks }: Props) {
  const color = `var(--color-${recommendation.toLowerCase()})`;

  const allSeries = [{ name: artist, data: artistData }, ...benchmarks];
  const weekMap = mergeToWeekMap(allSeries);

  const chartData = artistData.map((point) => {
    const row: Record<string, string | number> = { week: point.week, [artist]: point.score };
    for (const b of benchmarks) {
      row[b.name] = weekMap[point.week]?.[b.name] ?? 0;
    }
    return row;
  });

  function formatWeek(week: string) {
    const d = new Date(week);
    return d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" });
  }

  const tickIndices = Array.from({ length: chartData.length }, (_, i) => i)
    .filter((i) => i % 4 === 0);
  const ticks = tickIndices.map((i) => chartData[i]?.week).filter(Boolean) as string[];

  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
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
        />
        <Legend
          wrapperStyle={{ fontSize: 11, color: "var(--color-text-secondary)", paddingTop: 8 }}
        />
        <Line
          type="monotone"
          dataKey={artist}
          stroke={color}
          strokeWidth={2.5}
          dot={false}
          activeDot={{ r: 4 }}
        />
        {benchmarks.map((b, i) => (
          <Line
            key={b.name}
            type="monotone"
            dataKey={b.name}
            stroke={BENCHMARK_COLORS[i % BENCHMARK_COLORS.length]}
            strokeWidth={1}
            strokeDasharray="4 2"
            dot={false}
            opacity={0.6}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
