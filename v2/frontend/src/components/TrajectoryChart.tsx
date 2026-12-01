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
  onBackfill?: () => void;
  backfilling?: boolean;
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
  onBackfill,
  backfilling,
}: Props) {
  const color = COLORS[recommendation];
  const hasSocialData = socialHistory.length > 1 &&
    socialHistory.some(p => p.instagram + p.youtube + p.tiktok > 0);

  if (hasSocialData) {
    const hasIg = socialHistory.some((p) => p.instagram > 0);
    const hasTt = socialHistory.some((p) => p.tiktok > 0);
    const hasYt = socialHistory.some((p) => p.youtube > 0);

    const maxVal = Math.max(...socialHistory.map(p => p.instagram + p.youtube + p.tiktok), 1);
    const yMax = Math.ceil(maxVal * 1.2);

    const tickIndices = Array.from({ length: socialHistory.length }, (_, i) => i)
      .filter(i => i % 4 === 0);
    const ticks = tickIndices.map(i => socialHistory[i]?.week).filter(Boolean);

    return (
      <div>
        <p style={{
          fontSize: 11, fontWeight: 700, letterSpacing: "0.08em",
          color: "var(--md-sys-color-on-surface-variant)", marginBottom: 12,
        }}>
          3-MONTH SOCIAL VOLUME ({[hasYt && "YOUTUBE", hasIg && "INSTAGRAM", hasTt && "TIKTOK"].filter(Boolean).join(" · ")})
        </p>
        <ResponsiveContainer width="100%" height={240}>
          <ComposedChart data={socialHistory} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
            <CartesianGrid stroke="var(--md-sys-color-outline-variant)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="week"
              ticks={ticks}
              tickFormatter={formatWeek}
              tick={{ fill: "var(--md-sys-color-on-surface-variant)", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              domain={[0, yMax]}
              tickFormatter={formatCount}
              tick={{ fill: "var(--md-sys-color-on-surface-variant)", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={36}
            />
            <Tooltip
              contentStyle={{
                background: "var(--md-sys-color-surface-container-high)",
                border: "1px solid var(--md-sys-color-outline-variant)",
                borderRadius: 12,
                color: "var(--md-sys-color-on-surface)",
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
            {hasIg && <Bar dataKey="instagram" stackId="a" fill={SOURCE_COLORS.instagram} radius={[0, 0, 0, 0]} />}
            {hasTt && <Bar dataKey="tiktok" stackId="a" fill={SOURCE_COLORS.tiktok} radius={[0, 0, 0, 0]} />}
            {hasYt && <Bar dataKey="youtube" stackId="a" fill={SOURCE_COLORS.youtube} radius={[4, 4, 0, 0]} />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // Fall back to signal trajectory area chart
  const data = trajectory;

  if (data.length < 2) {
    const score = Math.max(0, Math.min(100, data[0]?.score ?? 0));
    const weekStr = data[0]?.week ? formatWeek(data[0].week) : "Today";
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: "8px 4px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <p style={{
            fontSize: 11, fontWeight: 700, letterSpacing: "0.08em",
            color: "var(--md-sys-color-on-surface-variant)", margin: 0,
          }}>
            SIGNAL SNAPSHOT ({weekStr.toUpperCase()})
          </p>
          <span style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 13, fontWeight: 700, color }}>
            {score} / 100
          </span>
        </div>
        <div style={{
          height: 12,
          width: "100%",
          borderRadius: 9999,
          background: "var(--md-sys-color-surface-container-highest)",
          overflow: "hidden",
        }}>
          <div style={{
            height: "100%",
            width: `${Math.max(8, score)}%`,
            borderRadius: 9999,
            background: color,
          }} />
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <p style={{ fontSize: 12, color: "var(--md-sys-color-on-surface-variant)", margin: 0 }}>
            1 weekly snapshot recorded. Pull 13 weeks of live YouTube video velocity to inspect the full curve.
          </p>
          {onBackfill && (
            <button
              type="button"
              onClick={onBackfill}
              disabled={backfilling}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                height: 36,
                padding: "0 16px",
                borderRadius: 9999,
                background: "var(--md-sys-color-primary-container)",
                color: "var(--md-sys-color-on-primary-container)",
                fontSize: 12,
                fontWeight: 700,
                cursor: backfilling ? "not-allowed" : "pointer",
                opacity: backfilling ? 0.6 : 1,
              }}
            >
              <span className="material-symbols-rounded" style={{ fontSize: 16 }}>
                {backfilling ? "progress_activity" : "history"}
              </span>
              {backfilling ? "Loading 13w YouTube…" : "Load 13-Week YouTube History"}
            </button>
          )}
        </div>
      </div>
    );
  }

  const peakIdx = data.length - 1 - weeksSincePeak;
  const peakWeek = data[peakIdx]?.week;
  const fourWeeksAgoWeek = data[data.length - 4]?.week;
  const tickIndices = Array.from({ length: data.length }, (_, i) => i).filter(i => i % 4 === 0);
  const ticks = tickIndices.map(i => data[i]?.week).filter(Boolean);

  return (
    <div>
      <p style={{
        fontSize: 11, fontWeight: 700, letterSpacing: "0.08em",
        color: "var(--md-sys-color-on-surface-variant)", marginBottom: 12,
      }}>
        SIGNAL TRAJECTORY
      </p>
      <ResponsiveContainer width="100%" height={240}>
        <ComposedChart data={data} margin={{ top: 24, right: 12, bottom: 0, left: -8 }}>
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
