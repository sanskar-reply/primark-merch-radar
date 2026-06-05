"use client";

import { useState } from "react";
import { fetchTrendDesign } from "@/lib/api";
import type { DesignConcept, TechPack, TrendDesignResponse } from "@/lib/types";
import TechPackModal from "./TechPackModal";
import styles from "./DesignPanel.module.scss";

interface Props {
  trendId: string;
  trendName: string;
}

type DemoTab = "gen_z" | "millennial";

const TAB_LABELS: Record<DemoTab, string> = {
  gen_z: "Gen Z",
  millennial: "Millennial",
};

export default function DesignPanel({ trendId, trendName }: Props) {
  const [design, setDesign] = useState<TrendDesignResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DemoTab>("gen_z");
  const [techPack, setTechPack] = useState<TechPack | null>(null);

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchTrendDesign(trendId);
      setDesign(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to generate designs");
    } finally {
      setLoading(false);
    }
  };

  const activeConcept: DesignConcept | null = design
    ? activeTab === "gen_z"
      ? design.gen_z
      : design.millennial
    : null;

  const activeTechPack: TechPack | null = design
    ? activeTab === "gen_z"
      ? design.gen_z_tech_pack
      : design.millennial_tech_pack
    : null;

  return (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>Design Concepts</h2>
        <p className={styles.panelSub}>
          AI-generated garment briefs for {trendName} — Gen Z and Millennial demographics
        </p>
      </div>

      {!design && !loading && (
        <div className={styles.ctaWrap}>
          <button className={styles.generateBtn} onClick={handleGenerate}>
            ✦ Generate Design Concepts
          </button>
          {error && <p className={styles.errorMsg}>{error}</p>}
        </div>
      )}

      {loading && (
        <div className={styles.skeletonWrap}>
          <div className={styles.skeletonTabs}>
            <div className={`${styles.skeletonTab} skeleton`} />
            <div className={`${styles.skeletonTab} skeleton`} />
          </div>
          <div className={styles.skeletonContent}>
            <div className={`${styles.skeletonSvg} skeleton`} />
            <div className={styles.skeletonMeta}>
              <div className={`${styles.skeletonLine} skeleton`} />
              <div className={`${styles.skeletonLineShort} skeleton`} />
            </div>
          </div>
        </div>
      )}

      {design && activeConcept && (
        <>
          <div className={styles.tabs}>
            {(["gen_z", "millennial"] as DemoTab[]).map((tab) => (
              <button
                key={tab}
                className={`${styles.tab} ${activeTab === tab ? styles.activeTab : ""}`}
                onClick={() => setActiveTab(tab)}
              >
                {TAB_LABELS[tab]}
              </button>
            ))}
          </div>

          <div className={styles.conceptCard}>
            <div className={styles.svgWrap}>
              <div
                className={styles.svgContainer}
                dangerouslySetInnerHTML={{ __html: activeConcept.svg }}
              />
            </div>

            <div className={styles.conceptMeta}>
              <div className={styles.aesthetic}>{activeConcept.aesthetic}</div>
              <div className={styles.productTitle}>{activeConcept.product_title}</div>
              <div className={styles.searchKeyword}>
                Google Trends keyword: <code>{activeConcept.search_keyword}</code>
              </div>

              <button
                className={styles.techPackBtn}
                onClick={() => setTechPack(activeTechPack)}
              >
                Get Brief →
              </button>
            </div>
          </div>

          <button className={styles.regenBtn} onClick={handleGenerate}>
            ↺ Regenerate
          </button>
        </>
      )}

      {techPack && (
        <TechPackModal techPack={techPack} onClose={() => setTechPack(null)} />
      )}
    </section>
  );
}
