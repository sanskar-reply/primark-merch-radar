"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Trend } from "@/lib/types";
import SafetyBadge from "./SafetyBadge";
import styles from "./HeroCard.module.scss";

interface Props {
  trend: Trend;
}

async function fetchWikiImage(name: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(name)}`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (!res.ok) return null;
    const data = await res.json();
    return data?.thumbnail?.source ?? data?.originalimage?.source ?? null;
  } catch {
    return null;
  }
}

export default function HeroCard({ trend }: Props) {
  const [imgSrc, setImgSrc] = useState<string | null>(
    trend.top_post?.image_url ?? null
  );

  useEffect(() => {
    fetchWikiImage(trend.name).then((url) => {
      if (url) setImgSrc(url);
    });
  }, [trend.name]);

  const regionLabels: Record<string, string> = {
    GB: "🇬🇧 UK", ES: "🇪🇸 Spain", FR: "🇫🇷 France", PL: "🇵🇱 Poland",
  };

  return (
    <Link href={`/trend/${trend.id}`} className={styles.hero}>
      <div className={styles.inner}>
        <div className={styles.left}>
          <div className={styles.eyebrow}>
            <span className={styles.buyPill}>BUY</span>
            {trend.cluster && (
              <span className={styles.clusterPill}>{trend.cluster}</span>
            )}
            {trend.safety_advisory.flagged && (
              <SafetyBadge reason={trend.safety_advisory.reason} />
            )}
          </div>

          <h2 className={styles.name}>{trend.name}</h2>

          {trend.summary && (
            <p className={styles.summary}>{trend.summary}</p>
          )}

          <div className={styles.meta}>
            {trend.regions.slice(0, 3).map((r) => (
              <span key={r} className={styles.region}>
                {regionLabels[r] ?? r}
              </span>
            ))}
            <span className={styles.confidence}>
              {Math.round(trend.confidence * 100)}% confidence
            </span>
          </div>

          <div className={styles.cta}>View trend →</div>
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
