"use client";

import { useMemo, useState } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Recommendation, SocialWeekPoint, TrajectoryPoint } from "@/lib/types";

interface Props {
  trajectory: TrajectoryPoint[];
  googleTrendsHistory?: TrajectoryPoint[];
  socialHistory: SocialWeekPoint[];
  recommendation: Recommendation;
  peakValue: number;
  weeksSincePeak: number;
}

type RangeKey = "4W" | "13W" | "6M" | "1Y" | "ALL";

const CANDIDATE_RANGES: { key: RangeKey; weeks: number }[] = [
  { key: "4W", weeks: 4 },
  { key: "13W", weeks: 13 },
  { key: "6M", weeks: 26 },
  { key: "1Y", weeks: 52 },
];

const GT_BLUE = "#4285F4";
const YT_RED = "#EA4335";

function toSundayWeek(week: string): string {
  const parsed = new Date(`${week.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return week.slice(0, 10);
  const day = parsed.getUTCDay(); // 0 = Sunday
  if (day !== 0) {
    parsed.setUTCDate(parsed.getUTCDate() - day);
  }
  return parsed.toISOString().slice(0, 10);
}

function isCurrentLiveWeek(week: string): boolean {
  const start = new Date(`${week.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(start)) return false;
  const now = Date.now();
  const ageDays = (now - start) / (1000 * 60 * 60 * 24);
  return ageDays >= -1 && ageDays < 8;
}

const _weekFormatCache = new Map<string, string>();
const _weekFmt = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

function formatWeek(week: string): string {
  const key = week.slice(0, 10);
  const cached = _weekFormatCache.get(key);
  if (cached) return cached;
  const d = new Date(`${key}T00:00:00Z`);
  const formatted = Number.isNaN(d.getTime()) ? key : _weekFmt.format(d);
  _weekFormatCache.set(key, formatted);
  return formatted;
}

function formatWeekLabel(week: string): string {
  const base = formatWeek(week);
  return isCurrentLiveWeek(week) ? `Wk of ${base} (live)` : `Wk of ${base}`;
}

function formatTick(week: string): string {
  const base = formatWeek(week);
  return isCurrentLiveWeek(week) ? `${base} (live)` : base;
}

function formatCount(value: number): string {
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return String(value);
}

interface MergedPoint {
  week: string;
  google_trends: number | null;
  youtube: number | null;
}

export default function TrajectoryChart({
  googleTrendsHistory = [],
  socialHistory,
}: Props) {
  const hasGt = googleTrendsHistory.length >= 2 && googleTrendsHistory.some((p) => p.score > 0);
  const hasYt = socialHistory.length >= 2 && socialHistory.some((p) => p.youtube > 0);

  const mergedTimeline = useMemo<MergedPoint[]>(() => {
    const map = new Map<string, MergedPoint>();
    if (hasGt) {
      for (const pt of googleTrendsHistory) {
        const key = toSundayWeek(pt.week);
        const existing = map.get(key);
        if (existing) {
          existing.google_trends = Math.max(existing.google_trends ?? 0, pt.score);
        } else {
          map.set(key, { week: key, google_trends: pt.score, youtube: null });
        }
      }
    }
    if (hasYt) {
      for (const pt of socialHistory) {
        const key = toSundayWeek(pt.week);
        const existing = map.get(key);
        if (existing) {
          existing.youtube = (existing.youtube ?? 0) + pt.youtube;
        } else {
          map.set(key, { week: key, google_trends: null, youtube: pt.youtube });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.week.localeCompare(b.week));
  }, [googleTrendsHistory, socialHistory, hasGt, hasYt]);

  const totalWeeks = mergedTimeline.length;

  // Only show range pills that actually have real history (no unexplained greyed-out buttons)
  const availableRanges = useMemo(() => {
    const list = CANDIDATE_RANGES.filter((r) => totalWeeks >= r.weeks);
    if (list.length === 0 || list[list.length - 1].weeks < totalWeeks) {
      list.push({ key: "ALL", weeks: totalWeeks });
    }
    return list;
  }, [totalWeeks]);

  const defaultRange: RangeKey =
    availableRanges.find((r) => r.key === "13W")?.key ??
    availableRanges[availableRanges.length - 1]?.key ??
    "ALL";
  const [range, setRange] = useState<RangeKey>(defaultRange);

  const activeRangeObj = availableRanges.find((r) => r.key === range) ?? availableRanges[availableRanges.length - 1];

  const { visibleData, ytDomainMax, ticks } = useMemo(() => {
    const visible = mergedTimeline.slice(-activeRangeObj.weeks);
    let maxYt = 1;
    for (const d of visible) {
      if ((d.youtube ?? 0) > maxYt) maxYt = d.youtube ?? 0;
    }
    const step = Math.max(1, Math.floor(visible.length / 5));
    const tks = visible
      .filter((_, idx) => idx % step === 0 || idx === visible.length - 1)
      .map((d) => d.week);
    return {
      visibleData: visible,
      ytDomainMax: Math.ceil(maxYt * 1.25),
      ticks: tks,
    };
  }, [mergedTimeline, activeRangeObj.weeks]);

  if (!hasGt && !hasYt) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: "16px 8px" }}>
        <p style={{
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: "0.08em",
          color: "var(--md-sys-color-on-surface-variant)",
          margin: 0,
        }}>
          HISTORICAL DEMAND TIMELINE
        </p>
        <p style={{ fontSize: 13, color: "var(--md-sys-color-on-surface-variant)", margin: 0 }}>
          Insufficient historical search or YouTube velocity data for this trend yet. No synthetic estimates are shown.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "flex-start",
        gap: 12,
        flexWrap: "wrap",
        marginBottom: 10,
      }}>
        <div>
          <p style={{
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: "0.08em",
            color: "var(--md-sys-color-on-surface-variant)",
            margin: 0,
          }}>
            REAL DEMAND HISTORY · {totalWeeks} WEEKS AVAILABLE
          </p>
          <p style={{ fontSize: 11, color: "var(--md-sys-color-on-surface-variant)", opacity: 0.85, margin: "3px 0 0" }}>
            {hasGt
              ? `Google Search Interest is indexed 0–100 (100 = peak week). Weekly buckets start Sunday${
                  visibleData.length > 0 ? ` — latest point: ${formatWeekLabel(visibleData[visibleData.length - 1].week)}` : ""
                }.`
              : "Weekly YouTube upload volume tracked via YouTube Data API v3."}
          </p>
        </div>

        {availableRanges.length > 1 && (
          <div
            role="group"
            aria-label="Timeline range"
            style={{
              display: "inline-flex",
              borderRadius: 9999,
              background: "var(--md-sys-color-surface-container-highest)",
              padding: 2,
            }}
          >
            {availableRanges.map((r) => {
              const active = activeRangeObj.key === r.key;
              return (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => setRange(r.key)}
                  style={{
                    height: 26,
                    padding: "0 10px",
                    borderRadius: 9999,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                    background: active ? "var(--md-sys-color-primary)" : "transparent",
                    color: active ? "var(--md-sys-color-on-primary)" : "var(--md-sys-color-on-surface-variant)",
                    transition: "background-color 150ms ease, color 150ms ease",
                  }}
                >
                  {r.key === "ALL" ? `All (${totalWeeks}w)` : r.key}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <ResponsiveContainer width="100%" height={240}>
        <ComposedChart data={visibleData} margin={{ top: 8, right: hasGt && hasYt ? 4 : 8, bottom: 0, left: -8 }}>
          <defs>
            <linearGradient id="gt-area-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={GT_BLUE} stopOpacity={0.22} />
              <stop offset="95%" stopColor={GT_BLUE} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--md-sys-color-outline-variant)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="week"
            ticks={ticks}
            tickFormatter={formatTick}
            tick={{ fill: "var(--md-sys-color-on-surface-variant)", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          {hasYt && (
            <YAxis
              yAxisId="yt"
              orientation="left"
              domain={[0, ytDomainMax]}
              tickFormatter={formatCount}
              tick={{ fill: "var(--md-sys-color-on-surface-variant)", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={36}
            />
          )}
          {hasGt && (
            <YAxis
              yAxisId="gt"
              orientation={hasYt ? "right" : "left"}
              domain={[0, 100]}
              tick={{ fill: GT_BLUE, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={32}
            />
          )}
          <Tooltip
            contentStyle={{
              background: "var(--md-sys-color-surface-container-high)",
              border: "1px solid var(--md-sys-color-outline-variant)",
              borderRadius: 12,
              color: "var(--md-sys-color-on-surface)",
              fontSize: 12,
            }}
            labelFormatter={(label) => formatWeekLabel(label as string)}
            formatter={(value, name) => {
              if (name === "google_trends") return [`${value} / 100 (relative peak)`, "Google Search Interest"];
              if (name === "youtube") return [`${(value as number).toLocaleString()} videos`, "YouTube"];
              return [String(value), String(name)];
            }}
          />
          <Legend
            wrapperStyle={{ fontSize: 12, paddingTop: 8 }}
            formatter={(value) => {
              if (value === "google_trends") return "Google Search Interest (0–100)";
              if (value === "youtube") return "YouTube Videos";
              return value;
            }}
          />
          {hasYt && (
            <Bar
              yAxisId="yt"
              dataKey="youtube"
              fill={YT_RED}
              fillOpacity={hasGt ? 0.45 : 0.85}
              radius={[4, 4, 0, 0]}
              maxBarSize={24}
              isAnimationActive={false}
            />
          )}
          {hasGt && (
            <Area
              yAxisId="gt"
              type="monotone"
              dataKey="google_trends"
              stroke={GT_BLUE}
              strokeWidth={2.5}
              fill="url(#gt-area-grad)"
              dot={false}
              connectNulls
              isAnimationActive={false}
              activeDot={{ r: 4, fill: GT_BLUE, strokeWidth: 0 }}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
