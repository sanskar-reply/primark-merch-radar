"use client";

import { useEffect } from "react";
import type { TechPack } from "@/lib/types";
import styles from "./TechPackModal.module.scss";

interface Props {
  techPack: TechPack;
  onClose: () => void;
}

const DEMO_LABELS: Record<string, string> = {
  gen_z: "Gen Z Collection",
  millennial: "Millennial Collection",
};

export default function TechPackModal({ techPack, onClose }: Props) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [onClose]);

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <div>
            <div className={styles.demoBadge}>{DEMO_LABELS[techPack.demographic] ?? techPack.demographic}</div>
            <h2 className={styles.title}>{techPack.name}</h2>
            <div className={styles.sku}>SKU: {techPack.sku}</div>
          </div>
          <button className={styles.closeBtn} onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className={styles.body}>
          <p className={styles.notes}>{techPack.designer_notes}</p>

          <div className={styles.grid}>
            <section className={styles.section}>
              <h3 className={styles.sectionTitle}>Materials</h3>
              <ul className={styles.list}>
                {techPack.materials.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </section>

            <section className={styles.section}>
              <h3 className={styles.sectionTitle}>Colorways</h3>
              <ul className={styles.list}>
                {techPack.colorways.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </section>
          </div>

          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>Specifications</h3>
            <table className={styles.specsTable}>
              <tbody>
                {techPack.specifications.map((s, i) => (
                  <tr key={i}>
                    <td className={styles.specPart}>{s.part}</td>
                    <td className={styles.specDesc}>{s.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <div className={styles.pricing}>
            <div className={styles.pricingItem}>
              <span className={styles.pricingLabel}>Lead Time</span>
              <span className={styles.pricingValue}>{techPack.manufacturing_lead_time}</span>
            </div>
            <div className={styles.pricingItem}>
              <span className={styles.pricingLabel}>Target FOB Cost</span>
              <span className={styles.pricingValue}>${techPack.target_cost_usd.toFixed(2)} USD</span>
            </div>
            <div className={styles.pricingItem}>
              <span className={styles.pricingLabel}>Suggested Retail</span>
              <span className={styles.pricingValue}>£{techPack.suggested_retail_gbp.toFixed(2)} GBP</span>
            </div>
          </div>
        </div>

        <div className={styles.footer}>
          <button className={styles.downloadBtn} onClick={() => window.print()}>
            ↓ Download Pack
          </button>
          <button className={styles.approveBtn}>
            ✓ Approve for Procurement
          </button>
        </div>
      </div>
    </div>
  );
}
