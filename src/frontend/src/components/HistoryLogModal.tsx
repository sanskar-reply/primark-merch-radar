"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { fetchTrendHistory } from "@/lib/api";
import type { TrendHistoryResponse } from "@/lib/types";

interface Props {
  activeRegion: string;
  onClose: () => void;
}

const WINDOWS = [7, 14, 30, 90];

export default function HistoryLogModal({ activeRegion, onClose }: Props) {
  const [days, setDays] = useState<number>(7);
  const [data, setData] = useState<TrendHistoryResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchTrendHistory(days, activeRegion === "ALL" ? undefined : activeRegion)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setLoading(false);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Could not load trend history log");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [days, activeRegion]);

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 60,
        background: "rgba(0, 0, 0, 0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <div
        style={{
          width: "min(860px, 100%)",
          maxHeight: "86vh",
          overflowY: "auto",
          borderRadius: 24,
          background: "var(--md-sys-color-surface)",
          color: "var(--md-sys-color-on-surface)",
          border: "1px solid var(--md-sys-color-outline-variant)",
          padding: 24,
          display: "flex",
          flexDirection: "column",
          gap: 18,
          boxShadow: "0 20px 60px rgba(0,0,0,0.28)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Historical Trend Log</h2>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--md-sys-color-on-surface-variant)" }}>
              Auditable day-by-day record of what was trending ({activeRegion === "ALL" ? "All Markets" : activeRegion})
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ display: "inline-flex", borderRadius: 9999, background: "var(--md-sys-color-surface-container)", padding: 2 }}>
              {WINDOWS.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setDays(w)}
                  style={{
                    height: 28,
                    padding: "0 12px",
                    borderRadius: 9999,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    background: days === w ? "var(--md-sys-color-primary)" : "transparent",
                    color: days === w ? "var(--md-sys-color-on-primary)" : "var(--md-sys-color-on-surface-variant)",
                  }}
                >
                  {w}d
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              style={{
                width: 32,
                height: 32,
                borderRadius: 9999,
                background: "var(--md-sys-color-surface-container)",
                color: "var(--md-sys-color-on-surface)",
                fontSize: 16,
                cursor: "pointer",
              }}
            >
              ✕
            </button>
          </div>
        </div>

        {loading && <div style={{ fontSize: 13, color: "var(--md-sys-color-on-surface-variant)" }}>Loading trend log…</div>}
        {error && <div style={{ fontSize: 13, color: "var(--color-remove)" }}>{error}</div>}

        {!loading && data && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
              <div style={{ padding: "12px 14px", borderRadius: 16, background: "var(--md-sys-color-surface-container)" }}>
                <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.7 }}>DAYS LOGGED</div>
                <div style={{ fontSize: 22, fontWeight: 800, fontFamily: "JetBrains Mono, monospace" }}>{data.dates_logged}</div>
              </div>
              <div style={{ padding: "12px 14px", borderRadius: 16, background: "var(--md-ext-buy-container)", color: "var(--md-ext-on-buy-container)" }}>
                <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.8 }}>NEW ENTRANTS</div>
                <div style={{ fontSize: 22, fontWeight: 800, fontFamily: "JetBrains Mono, monospace" }}>{data.movers.new_entrants.length}</div>
              </div>
              <div style={{ padding: "12px 14px", borderRadius: 16, background: "var(--md-sys-color-primary-container)", color: "var(--md-sys-color-on-primary-container)" }}>
                <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.8 }}>UPGRADED TO BUY</div>
                <div style={{ fontSize: 22, fontWeight: 800, fontFamily: "JetBrains Mono, monospace" }}>{data.movers.upgraded_to_buy.length}</div>
              </div>
              <div style={{ padding: "12px 14px", borderRadius: 16, background: "var(--md-sys-color-surface-container)" }}>
                <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.7 }}>FADING / DROPPED</div>
                <div style={{ fontSize: 22, fontWeight: 800, fontFamily: "JetBrains Mono, monospace" }}>{data.movers.fading_or_dropped.length}</div>
              </div>
            </div>

            {data.snapshots_by_date.length === 0 ? (
              <p style={{ fontSize: 13, color: "var(--md-sys-color-on-surface-variant)" }}>
                No historical snapshots recorded in this {days}-day window yet. Each scheduled or manual Refresh logs today&apos;s board automatically.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                {data.snapshots_by_date.map((snap) => (
                  <div key={snap.date} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ fontSize: 12, fontWeight: 800, color: "var(--md-sys-color-primary)", letterSpacing: "0.05em" }}>
                      {snap.date} · {snap.count} trends tracked
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 8 }}>
                      {snap.trends.slice(0, 12).map((t) => (
                        <Link
                          key={`${snap.date}-${t.trend_id}`}
                          href={`/trend/${t.trend_id}`}
                          prefetch={false}
                          onClick={onClose}
                          style={{
                            padding: "10px 12px",
                            borderRadius: 12,
                            background: "var(--md-sys-color-surface-container)",
                            textDecoration: "none",
                            color: "inherit",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 8,
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {t.name}
                            </div>
                            <div style={{ fontSize: 11, color: "var(--md-sys-color-on-surface-variant)" }}>
                              {t.vertical} · {t.regions.slice(0, 3).join(", ")}
                              {t.gt_percent_gain ? ` · +${t.gt_percent_gain}% GT` : ""}
                            </div>
                          </div>
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 800,
                              padding: "3px 8px",
                              borderRadius: 9999,
                              background:
                                t.recommendation === "BUY"
                                  ? "var(--md-ext-buy-container)"
                                  : "var(--md-sys-color-surface-container-highest)",
                              color:
                                t.recommendation === "BUY"
                                  ? "var(--md-ext-on-buy-container)"
                                  : "var(--md-sys-color-on-surface)",
                            }}
                          >
                            {t.recommendation}
                          </span>
                        </Link>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
