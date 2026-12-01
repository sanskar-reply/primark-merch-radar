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

const PERSON_OR_CULTURE_RE =
  /(singer|rapper|musician|band|artist|songwriter|dj|record producer|footballer|athlete|actor|actress|film|movie|television|series|video game|festival|fashion|aesthetic|subculture|duo|group)/i;

const REJECT_WIKI_RE =
  /(dog|breed|animal|mammal|plant|insect|municipality|village|river|disambiguation|chemical|element)/i;

async function tryWikiSummary(title: string, requireCultureMatch: boolean): Promise<string | null> {
  try {
    const res = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
      { signal: AbortSignal.timeout(3500) }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const desc = `${data?.description ?? ""} ${data?.extract ?? ""}`;
    if (data?.type === "disambiguation" || REJECT_WIKI_RE.test(data?.description ?? "")) {
      return null;
    }
    if (requireCultureMatch && !PERSON_OR_CULTURE_RE.test(desc)) {
      return null;
    }
    return data?.originalimage?.source ?? data?.thumbnail?.source ?? null;
  } catch {
    return null;
  }
}

async function fetchArtistImage(name: string, vertical?: string): Promise<string | null> {
  const base = toTitleCase(name);

  // 1. Try disambiguated Wikipedia pages first for ambiguous names (e.g. Pitbull -> Pitbull_(rapper))
  const direct = await tryWikiSummary(base, true);
  if (direct) return direct;

  for (const suffix of ["_(rapper)", "_(singer)", "_(musician)", "_(band)"]) {
    const disambig = await tryWikiSummary(`${base}${suffix}`, false);
    if (disambig) return disambig;
  }

  // 2. iTunes Search API fallback (safe music-domain artwork, never returns dogs/animals!)
  if (!vertical || vertical === "Music") {
    try {
      const res = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(name)}&entity=song&limit=1`,
        { signal: AbortSignal.timeout(3500) }
      );
      if (res.ok) {
        const data = await res.json();
        const art: string | undefined = data?.results?.[0]?.artworkUrl100;
        if (art) return art.replace("100x100bb", "600x600bb");
      }
    } catch {
      // ignore
    }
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
    fetchArtistImage(trend.name, trend.vertical).then((url) => {
      if (!cancelled && url) setImgSrc(url);
    });
    return () => {
      cancelled = true;
    };
  }, [trend.name, trend.vertical, trend.top_post?.image_url]);

  const regionLabels: Record<string, string> = {
    GB: "🇬🇧 UK",
    IE: "🇮🇪 Ireland",
    ES: "🇪🇸 Spain",
    FR: "🇫🇷 France",
    PL: "🇵🇱 Poland",
    DE: "🇩🇪 Germany",
    IT: "🇮🇹 Italy",
    NL: "🇳🇱 Netherlands",
    US: "🇺🇸 US",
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
              title="Filtered, clustered, and summarized by Gemini 3.5 Flash Lite"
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
