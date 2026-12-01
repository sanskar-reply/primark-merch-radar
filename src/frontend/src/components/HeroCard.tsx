"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Trend } from "@/lib/types";
import ProvenanceBadge from "./ProvenanceBadge";
import SafetyBadge from "./SafetyBadge";
import styles from "./HeroCard.module.scss";

interface Props {
  trend: Trend;
}

function toTitleCase(str: string): string {
  return str
    .trim()
    .split(/\s+/)
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ""))
    .join("_");
}

async function fetchArtistImage(name: string): Promise<string | null> {
  // 1. Wikipedia REST summary (Title-Cased to avoid 404 on lowercase names)
  try {
    const wikiTitle = toTitleCase(name);
    const res = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wikiTitle)}`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (res.ok) {
      const data = await res.json();
      const url = data?.originalimage?.source ?? data?.thumbnail?.source ?? null;
      if (url) return url;
    }
  } catch {
    // fall through to iTunes
  }

  // 2. iTunes Search API fallback (free, no key, reliable high-res music artwork)
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(name)}&entity=song&limit=1`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (res.ok) {
      const data = await res.json();
      const art: string | undefined = data?.results?.[0]?.artworkUrl100;
      if (art) return art.replace("100x100bb", "600x600bb");
    }
  } catch {
    // ignore
  }

  return null;
}

export default function HeroCard({ trend }: Props) {
  const [imgSrc, setImgSrc] = useState<string | null>(
    trend.top_post?.image_url ?? null
  );

  useEffect(() => {
    if (trend.top_post?.image_url) {
      setImgSrc(trend.top_post.image_url);
      return;
    }
    let cancelled = false;
    fetchArtistImage(trend.name).then((url) => {
      if (!cancelled && url) setImgSrc(url);
    });
    return () => {
      cancelled = true;
    };
  }, [trend.name, trend.top_post?.image_url]);

  const regionLabels: Record<string, string> = {
    GB: "🇬🇧 UK",
    ES: "🇪🇸 Spain",
    FR: "🇫🇷 France",
    PL: "🇵🇱 Poland",
  };

  return (
    <Link href={`/trend/${trend.id}`} className={styles.hero}>
      <div className={styles.inner}>
        <div className={styles.left}>
          <div className={styles.eyebrow}>
            <span className={styles.buyPill}>
              <span className="material-symbols-rounded" style={{ fontSize: 15 }}>
                trending_up
              </span>
              TOP BUY SIGNAL
            </span>
            {trend.cluster && (
              <span className={styles.clusterPill}>{trend.cluster}</span>
            )}
            <ProvenanceBadge
              kind="ai"
              label="GEMINI RANKED"
              title="Filtered, clustered, and summarized by Gemini 2.5 Flash"
            />
            {trend.safety_advisory.flagged && (
              <SafetyBadge reason={trend.safety_advisory.reason} />
            )}
          </div>

          <h2 className={styles.name}>{trend.name}</h2>

          {trend.summary && (
            <p className={styles.summary}>{trend.summary}</p>
          )}

          <div className={styles.meta}>
            {trend.regions.slice(0, 4).map((r) => (
              <span key={r} className={styles.region}>
                {regionLabels[r] ?? r}
              </span>
            ))}
            <span className={styles.confidence}>
              {Math.round(trend.confidence * 100)}% confidence
            </span>
          </div>

          <div className={styles.cta}>
            <span>Inspect trend &amp; generate brief</span>
            <span className="material-symbols-rounded" style={{ fontSize: 18 }}>
              arrow_forward
            </span>
          </div>
        </div>

        <div className={styles.right}>
          {imgSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imgSrc}
              alt={trend.name}
              className={styles.photo}
              onError={() => setImgSrc(null)}
            />
          ) : (
            <div className={styles.photoPlaceholder}>
              <span className={styles.placeholderInitial}>
                {trend.name.charAt(0).toUpperCase()}
              </span>
            </div>
          )}
        </div>
      </div>
    </Link>
  );
}
