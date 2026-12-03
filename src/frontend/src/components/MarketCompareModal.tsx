"use client";

import { useEffect, useState } from "react";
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
import { fetchMarketCompare, fetchProactivePlays } from "@/lib/api";
import type { MarketCompareResponse, ProactivePlaysResponse } from "@/lib/types";

interface Props {
  onClose: () => void;
}

const MARKETS = [
  { code: "ES", label: "🇪🇸 Spain" },
  { code: "GB", label: "🇬🇧 United Kingdom" },
  { code: "IE", label: "🇮🇪 Ireland" },
  { code: "FR", label: "🇫🇷 France" },
  { code: "DE", label: "🇩🇪 Germany" },
  { code: "US", label: "🇺🇸 United States" },
  { code: "IT", label: "🇮🇹 Italy" },
  { code: "PL", label: "🇵🇱 Poland" },
];

export default function MarketCompareModal({ onClose }: Props) {
  const [mode, setMode] = useState<"proactive" | "custom">("proactive");
  const [proactive, setProactive] = useState<ProactivePlaysResponse | null>(null);
  const [source, setSource] = useState<string>("ES");
  const [target, setTarget] = useState<string>("GB");
  const [customData, setCustomData] = useState<MarketCompareResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    if (mode === "proactive") {
      fetchProactivePlays(6)
        .then((res) => {
          if (!cancelled) {
            setProactive(res);
            setLoading(false);
          }
        })
        .catch((e) => {
          if (!cancelled) {
            setError(e instanceof Error ? e.message : "Could not load proactive plays");
            setLoading(false);
          }
        });
    } else {
      fetchMarketCompare(source, target)
        .then((res) => {
          if (!cancelled) {
            setCustomData(res);
            setLoading(false);
          }
        })
        .catch((e) => {
          if (!cancelled) {
            setError(e instanceof Error ? e.message : "Could not load market comparison");
            setLoading(false);
          }
        });
    }
    return () => {
      cancelled = true;
    };
  }, [mode, source, target]);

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
          width: "min(960px, 100%)",
          maxHeight: "88vh",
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
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Cross-Market Commercial Plays</h2>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--md-sys-color-on-surface-variant)" }}>
              Automatically surfaces wearable trends surging in one market that deliver higher Primark revenue in flagship markets
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ display: "inline-flex", borderRadius: 9999, background: "var(--md-sys-color-surface-container)", padding: 2 }}>
              <button
                type="button"
                onClick={() => setMode("proactive")}
                style={{
                  height: 28,
                  padding: "0 12px",
                  borderRadius: 9999,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  background: mode === "proactive" ? "var(--md-sys-color-primary)" : "transparent",
                  color: mode === "proactive" ? "var(--md-sys-color-on-primary)" : "var(--md-sys-color-on-surface-variant)",
                }}
              >
                Proactive Plays
              </button>
              <button
                type="button"
                onClick={() => setMode("custom")}
                style={{
                  height: 28,
                  padding: "0 12px",
                  borderRadius: 9999,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  background: mode === "custom" ? "var(--md-sys-color-primary)" : "transparent",
                  color: mode === "custom" ? "var(--md-sys-color-on-primary)" : "var(--md-sys-color-on-surface-variant)",
                }}
              >
                Custom Market Pair
              </button>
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

        {/* Plain-English ⓘ Explainer Banner */}
        <div
          style={{
            padding: "10px 14px",
            borderRadius: 12,
            background: "var(--md-sys-color-surface-container)",
            fontSize: 12,
            lineHeight: 1.5,
            color: "var(--md-sys-color-on-surface-variant)",
            display: "flex",
            alignItems: "flex-start",
            gap: 8,
          }}
        >
          <span className="material-symbols-rounded" style={{ fontSize: 16, color: "var(--md-sys-color-primary)", marginTop: 1 }}>
            info
          </span>
          <div>
            <strong>How to read this:</strong>{" "}
            <strong>Surging (+%)</strong> is the real Google Trends search jump in the leading country.{" "}
            <strong>Revenue Impact (×)</strong> weights Primark&apos;s target vs leading market size (<strong>50% Store Count</strong> + <strong>30% GDP/capita</strong> + <strong>20% Population</strong>) — e.g. stocking UK (195 stores) vs Italy (18 stores) reaches ~10× more floorspace.{" "}
            <strong>Flagship stores</strong> are Primark&apos;s highest-footfall launch stores in that target market.
          </div>
        </div>

        {mode === "custom" && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "var(--md-sys-color-on-surface-variant)" }}>Leading Market:</span>
            <select
              aria-label="Leading market"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              style={{
                height: 32,
                padding: "0 10px",
                borderRadius: 9999,
                border: "1px solid var(--md-sys-color-outline-variant)",
                background: "var(--md-sys-color-surface-container)",
                color: "var(--md-sys-color-on-surface)",
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              {MARKETS.map((m) => (
                <option key={m.code} value={m.code}>{m.label}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => { setSource(target); setTarget(source); }}
              style={{ height: 32, padding: "0 10px", borderRadius: 9999, background: "var(--md-sys-color-surface-container-highest)", fontWeight: 700, cursor: "pointer" }}
            >
              ⇄
            </button>
            <span style={{ fontSize: 12, fontWeight: 700, color: "var(--md-sys-color-on-surface-variant)" }}>Target Revenue Market:</span>
            <select
              aria-label="Target revenue market"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              style={{
                height: 32,
                padding: "0 10px",
                borderRadius: 9999,
                border: "1px solid var(--md-sys-color-outline-variant)",
                background: "var(--md-sys-color-surface-container)",
                color: "var(--md-sys-color-on-surface)",
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              {MARKETS.map((m) => (
                <option key={m.code} value={m.code}>{m.label}</option>
              ))}
            </select>
          </div>
        )}

        {loading && (
          <div style={{ fontSize: 13, color: "var(--md-sys-color-on-surface-variant)" }}>
            Filtering commercial merch trends across BigQuery Google Trends &amp; calculating flagship revenue priority…
          </div>
        )}
        {error && <div style={{ fontSize: 13, color: "var(--color-remove)" }}>{error}</div>}

        {!loading && mode === "proactive" && proactive && (
          proactive.plays.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--md-sys-color-on-surface-variant)" }}>
              No commercial merch spillover plays found in today&apos;s BigQuery partition. Try switching to Custom Market Pair or refreshing the radar.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {proactive.plays.map((play) => (
                <div
                  key={`${play.source_geo}-${play.target_geo}-${play.term}`}
                  style={{
                    padding: 18,
                    borderRadius: 18,
                    background: "var(--md-sys-color-surface-container)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 16, fontWeight: 800 }}>{play.term}</span>
                      <span style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: "3px 8px",
                        borderRadius: 9999,
                        background: "var(--md-ext-buy-container)",
                        color: "var(--md-ext-on-buy-container)",
                      }}>
                        {play.source_geo} → {play.target_geo} · {play.commercial_multiplier}× REVENUE IMPACT
                      </span>
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
                    <div style={{ padding: "10px 12px", borderRadius: 12, background: "var(--md-sys-color-surface)" }}>
                      <div style={{ fontSize: 10, fontWeight: 800, opacity: 0.7 }}>1. WHERE IT&apos;S BREAKING</div>
                      <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>{play.where_breaking}</div>
                    </div>
                    <div style={{ padding: "10px 12px", borderRadius: 12, background: "var(--md-sys-color-surface)" }}>
                      <div style={{ fontSize: 10, fontWeight: 800, color: "var(--md-sys-color-primary)" }}>2. WHERE TO STOCK FIRST</div>
                      <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>{play.where_to_stock_first}</div>
                    </div>
                  </div>

                  <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
                    <strong>Why it matters:</strong> {play.commercial_brief || play.why_it_matters_here}
                  </p>
                  {play.flagship_rollout && (
                    <div style={{ fontSize: 12, fontWeight: 700, color: "var(--md-sys-color-primary)" }}>
                      Recommended 2-Week Rollout: {play.flagship_rollout}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )
        )}

        {!loading && mode === "custom" && customData && (
          <>
            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: 10,
              padding: 14,
              borderRadius: 16,
              background: "var(--md-sys-color-surface-container)",
            }}>
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, opacity: 0.7 }}>STORE FOOTPRINT</div>
                <div style={{ fontSize: 15, fontWeight: 800, fontFamily: "JetBrains Mono, monospace" }}>
                  {customData.market_profile.source.stores} → {customData.market_profile.target.stores} ({customData.market_profile.store_ratio}×)
                </div>
              </div>
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, opacity: 0.7 }}>GDP / CAPITA (USD)</div>
                <div style={{ fontSize: 15, fontWeight: 800, fontFamily: "JetBrains Mono, monospace" }}>
                  ${(customData.market_profile.source.gdp_per_capita_usd / 1000).toFixed(0)}k → ${(customData.market_profile.target.gdp_per_capita_usd / 1000).toFixed(0)}k ({customData.market_profile.gdp_ratio}×)
                </div>
              </div>
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, opacity: 0.7 }}>POPULATION</div>
                <div style={{ fontSize: 15, fontWeight: 800, fontFamily: "JetBrains Mono, monospace" }}>
                  {customData.market_profile.source.population_m}M → {customData.market_profile.target.population_m}M ({customData.market_profile.population_ratio}×)
                </div>
              </div>
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, opacity: 0.7 }}>COMMERCIAL MULTIPLIER</div>
                <div style={{ fontSize: 18, fontWeight: 800, color: "var(--md-sys-color-primary)", fontFamily: "JetBrains Mono, monospace" }}>
                  {customData.market_profile.composite_multiplier}×
                </div>
              </div>
            </div>

            {customData.opportunities.length === 0 ? (
              <p style={{ fontSize: 13, color: "var(--md-sys-color-on-surface-variant)" }}>
                No wearable/licensable spillover candidates found for {source} → {target} today (sports fixtures &amp; non-merch news filtered out).
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {customData.opportunities.map((opp) => (
                  <div key={opp.term} style={{ padding: 16, borderRadius: 16, background: "var(--md-sys-color-surface-container)", display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 15, fontWeight: 800 }}>{opp.term}</span>
                      <span style={{ fontSize: 12, fontFamily: "JetBrains Mono, monospace", fontWeight: 700 }}>
                        {source}: {opp.source_score}/100 {opp.source_percent_gain ? `(+${opp.source_percent_gain}%)` : ""} · {target}: {opp.target_score}/100
                      </span>
                    </div>
                    {opp.commercial_brief && <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>{opp.commercial_brief}</p>}
                    {opp.flagship_rollout && <div style={{ fontSize: 12, fontWeight: 600, color: "var(--md-sys-color-primary)" }}>Rollout: {opp.flagship_rollout}</div>}
                    {opp.dual_series.length >= 2 && (
                      <ResponsiveContainer width="100%" height={130}>
                        <LineChart data={opp.dual_series} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
                          <CartesianGrid stroke="var(--md-sys-color-outline-variant)" strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="week" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                          <Line type="monotone" dataKey="source_score" name={customData.market_profile.source.name} stroke="#EA4335" strokeWidth={2} dot={false} isAnimationActive={false} />
                          <Line type="monotone" dataKey="target_score" name={customData.market_profile.target.name} stroke="#4285F4" strokeWidth={2.5} dot={false} isAnimationActive={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    )}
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
