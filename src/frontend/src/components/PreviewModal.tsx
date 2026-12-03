"use client";

import { useState } from "react";
import { submitTrend, triggerPreview, triggerRefresh } from "@/lib/api";
import type { OracleCandidate, OraclePreviewResponse, RefreshJob, Trend } from "@/lib/types";
import styles from "./PreviewModal.module.scss";

const MOMENTUM_LABELS: Record<string, string> = {
  breaking: "Breaking",
  rising: "Rising",
  peaked: "Peaked",
};

const TYPE_LABELS: Record<string, string> = {
  artist: "Artist",
  aesthetic: "Aesthetic",
  event: "Event",
  fashion_moment: "Fashion",
  genre: "Genre",
};

interface Props {
  regions: string[];
  onClose: () => void;
  onRefreshStarted: (job: RefreshJob) => void;
  onTrendAdded?: (trend: Trend) => void;
}

export default function PreviewModal({ regions, onClose, onRefreshStarted, onTrendAdded }: Props) {
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [result, setResult] = useState<OraclePreviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [geoFilter, setGeoFilter] = useState<string>("ALL");

  const handleRun = async () => {
    setState("loading");
    setError(null);
    try {
      const data = await triggerPreview(regions);
      setResult(data);
      setState("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Preview failed");
      setState("error");
    }
  };

  const handleFullRefresh = async () => {
    try {
      const job = await triggerRefresh(regions.length === 1 ? regions[0] : undefined, false);
      onRefreshStarted(job);
      onClose();
    } catch {
      // ignore — parent handles refresh errors
    }
  };

  const allGeos = result
    ? ["ALL", ...Array.from(new Set(result.candidates.map((c) => c.geo))).sort()]
    : [];

  const displayed = result
    ? result.candidates.filter((c) => geoFilter === "ALL" || c.geo === geoFilter)
    : [];

  return (
    <div className={styles.overlay} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={styles.modal}>
        <div className={styles.header}>
          <div className={styles.title}>Live Web Scan (Preview)</div>
          <button className={styles.close} onClick={onClose}>✕</button>
        </div>

        {state === "idle" && (
          <div className={styles.intro}>
            <p className={styles.introText}>
              Test what&apos;s breaking right now without changing your live board — Gemini scans today&apos;s web &amp; press
              and cross-checks official BigQuery Google Trends across {regions.join(", ")} (~20–30 seconds).
            </p>
            <button className={styles.runBtn} onClick={handleRun}>
              Scan Breaking Signals
            </button>
          </div>
        )}

        {state === "loading" && (
          <div className={styles.loadingState}>
            <div className={styles.spinner} />
            <div className={styles.loadingText}>Searching the web…</div>
            <div className={styles.loadingSubtext}>Gemini is scanning for what&apos;s trending now</div>
          </div>
        )}

        {state === "error" && (
          <div className={styles.errorState}>
            <div className={styles.errorText}>{error}</div>
            <button className={styles.runBtn} onClick={handleRun}>Try Again</button>
          </div>
        )}

        {state === "done" && result && (
          <>
            <div className={styles.summary}>
              <span className={styles.summaryCount}>{result.total_candidates} candidates</span>
              <span className={styles.summaryMeta}>
                {result.candidates.filter((c) => c.momentum === "breaking").length} breaking ·{" "}
                {result.candidates.filter((c) => c.momentum === "rising").length} rising ·{" "}
                {result.candidates.filter((c) => c.momentum === "peaked").length} peaked
              </span>
            </div>

            {allGeos.length > 2 && (
              <div className={styles.geoTabs}>
                {allGeos.map((g) => (
                  <button
                    key={g}
                    className={`${styles.geoTab} ${geoFilter === g ? styles.activeGeo : ""}`}
                    onClick={() => setGeoFilter(g)}
                  >
                    {g}
                  </button>
                ))}
              </div>
            )}

            <div className={styles.candidateList}>
              {displayed.map((c, i) => (
                <CandidateRow key={i} candidate={c} onTrendAdded={onTrendAdded} />
              ))}
            </div>

            <div className={styles.footer}>
              <button className={styles.rerunBtn} onClick={handleRun}>
                Re-scan Web
              </button>
              <button className={styles.fullRefreshBtn} onClick={handleFullRefresh}>
                Update Main Board ↗
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function CandidateRow({ candidate: c, onTrendAdded }: { candidate: OracleCandidate; onTrendAdded?: (trend: Trend) => void }) {
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);

  const handleAdd = async () => {
    if (adding || added) return;
    setAdding(true);
    try {
      const created = await submitTrend({ name: c.name, hashtags: c.hashtags, region: c.geo, force: true });
      setAdded(true);
      onTrendAdded?.(created);
    } catch {
      // ignore transient error
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className={`${styles.candidate} ${styles[`momentum_${c.momentum}`]}`}>
      <div className={styles.candidateHeader}>
        <div className={styles.candidateName}>{c.name}</div>
        <div className={styles.candidateMeta}>
          <span className={`${styles.momentumBadge} ${styles[`m_${c.momentum}`]}`}>
            {MOMENTUM_LABELS[c.momentum] ?? c.momentum}
          </span>
          <span className={styles.typeBadge}>{TYPE_LABELS[c.type] ?? c.type}</span>
          <span className={styles.geoBadge}>{c.geo}</span>
          {c.google_trends_score !== null && (
            <span className={styles.gtScore} title="Google Trends score (0-100)">
              GT {c.google_trends_score}
            </span>
          )}
          <button
            type="button"
            onClick={handleAdd}
            disabled={adding || added}
            style={{
              height: 24,
              padding: "0 10px",
              borderRadius: 9999,
              fontSize: 11,
              fontWeight: 700,
              cursor: adding || added ? "default" : "pointer",
              background: added ? "var(--md-ext-buy-container)" : "var(--md-sys-color-primary-container)",
              color: added ? "var(--md-ext-on-buy-container)" : "var(--md-sys-color-on-primary-container)",
            }}
          >
            {added ? "✓ Added" : adding ? "Adding…" : "+ Add to Board"}
          </button>
        </div>
      </div>
      {c.why && <div className={styles.candidateWhy}>{c.why}</div>}
      {c.hashtags.length > 0 && (
        <div className={styles.hashtagRow}>
          {c.hashtags.slice(0, 6).map((h) => (
            <span key={h} className={styles.hashtag}>{h}</span>
          ))}
        </div>
      )}
    </div>
  );
}
