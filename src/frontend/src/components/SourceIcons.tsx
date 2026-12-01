import type { TrendSource } from "@/lib/types";

interface Props {
  sources: TrendSource[];
  showLabels?: boolean;
}

const SOURCE_META: Record<string, { label: string; title: string }> = {
  google_trends: { label: "Google Trends", title: "Live Google Trends RSS" },
  youtube: { label: "YouTube", title: "Live YouTube Data API & Apple Music Charts" },
  x: { label: "Web & Press", title: "Live Music/Culture Press RSS & Google Search Grounding" },
  instagram: { label: "Instagram", title: "Instagram Engagement" },
  tiktok: { label: "TikTok", title: "TikTok Engagement" },
};

function SourceSvg({ source }: { source: TrendSource }) {
  if (source === "google_trends") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z" />
        <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1C3.3 21.3 7.3 24 12 24z" />
        <path fill="#FBBC05" d="M5.3 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.3C.5 8.2 0 10 0 12s.5 3.8 1.3 5.4l4-3.1z" />
        <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
      </svg>
    );
  }
  if (source === "youtube") {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#FF0000"
          d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8z"
        />
        <path fill="#FFFFFF" d="M9.6 15.6V8.4l6.3 3.6-6.3 3.6z" />
      </svg>
    );
  }
  if (source === "instagram") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="2" y="2" width="20" height="20" rx="6" fill="none" stroke="#E1306C" strokeWidth="2.2" />
        <circle cx="12" cy="12" r="4.2" fill="none" stroke="#E1306C" strokeWidth="2.2" />
        <circle cx="17.5" cy="6.5" r="1.3" fill="#E1306C" />
      </svg>
    );
  }
  if (source === "tiktok") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M19.3 6.7a4.9 4.9 0 0 1-3-1.1V15a5.7 5.7 0 1 1-4.9-5.6v3a2.7 2.7 0 1 0 1.9 2.6V2h3a4.9 4.9 0 0 0 3 3.7v1z"
        />
      </svg>
    );
  }
  // Web & Press (RSS + Google Search Grounding)
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" fill="none" stroke="#00AFDB" strokeWidth="2" />
      <path fill="none" stroke="#00AFDB" strokeWidth="1.8" d="M2.5 12h19M12 2.5c2.8 2.8 4.2 6 4.2 9.5s-1.4 6.7-4.2 9.5c-2.8-2.8-4.2-6-4.2-9.5S9.2 5.3 12 2.5z" />
    </svg>
  );
}

export default function SourceIcons({ sources, showLabels = false }: Props) {
  const unique = Array.from(new Set(sources)).slice(0, 4);
  if (unique.length === 0) return null;

  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      {unique.map((src) => {
        const meta = SOURCE_META[src] ?? { label: src, title: src };
        return (
          <span
            key={src}
            title={meta.title}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              padding: showLabels ? "3px 8px" : "3px",
              borderRadius: 9999,
              background: "var(--md-sys-color-surface-container)",
              color: "var(--md-sys-color-on-surface-variant)",
              fontSize: 11,
              fontWeight: 600,
              lineHeight: 1,
            }}
          >
            <SourceSvg source={src} />
            {showLabels && <span>{meta.label}</span>}
          </span>
        );
      })}
    </div>
  );
}
