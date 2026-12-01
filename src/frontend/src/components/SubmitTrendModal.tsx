"use client";

import { useEffect, useRef, useState } from "react";
import { submitTrend } from "@/lib/api";
import type { Trend } from "@/lib/types";
import styles from "./SubmitTrendModal.module.scss";

interface Props {
  onClose: () => void;
  onSuccess: (trend: Trend) => void;
  activeRegion?: string;
}

type Step = "input" | "validating" | "fetching" | "done" | "error";

const STEP_LABELS: Record<Step, string> = {
  input: "",
  validating: "Validating trend…",
  fetching: "Fetching engagement data…",
  done: "Done!",
  error: "",
};

export default function SubmitTrendModal({ onClose, onSuccess, activeRegion }: Props) {
  const [name, setName] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [step, setStep] = useState<Step>("input");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const handleSubmit = async (force = false) => {
    if (!name.trim()) return;
    setError(null);
    setStep("validating");

    await new Promise((r) => setTimeout(r, 400));
    setStep("fetching");

    try {
      const hashtagList = hashtags
        .split(",")
        .map((h) => h.trim().replace(/^#/, ""))
        .filter(Boolean);

      const trend = await submitTrend({
        name: name.trim(),
        hashtags: hashtagList.length > 0 ? hashtagList : undefined,
        region: activeRegion && activeRegion !== "ALL" ? activeRegion : "GB",
        force,
      });

      setStep("done");
      await new Promise((r) => setTimeout(r, 600));
      onSuccess(trend);
      onClose();
    } catch (e) {
      setStep("error");
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  };

  const isProcessing = step === "validating" || step === "fetching";

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h2 className={styles.title}>Add a Trend</h2>
          <button className={styles.closeBtn} onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className={styles.body}>
          {(step === "input" || step === "error") && (
            <>
              <div className={styles.field}>
                <label className={styles.label}>Trend name</label>
                <input
                  ref={inputRef}
                  className={styles.input}
                  type="text"
                  placeholder="e.g. Jude Bellingham, Chappell Roan, Blokecore"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSubmit(false)}
                />
              </div>

              <div className={styles.field}>
                <label className={styles.label}>Hashtags (optional)</label>
                <input
                  className={styles.input}
                  type="text"
                  placeholder="#chappellroan, #pinkponyclub"
                  value={hashtags}
                  onChange={(e) => setHashtags(e.target.value)}
                />
                <span className={styles.hint}>Comma-separated. Helps validate faster.</span>
              </div>

              {error && (
                <div className={styles.errorMsg}>
                  <div>{error}</div>
                  <button
                    type="button"
                    onClick={() => handleSubmit(true)}
                    style={{
                      marginTop: 8,
                      fontSize: 12,
                      fontWeight: 700,
                      color: "var(--md-sys-color-primary)",
                      textDecoration: "underline",
                      display: "block",
                    }}
                  >
                    Buyer Override: Add to Watch.it anyway →
                  </button>
                </div>
              )}
            </>
          )}

          {isProcessing && (
            <div className={styles.statusWrap}>
              <div className={styles.spinner} />
              <span className={styles.statusLabel}>{STEP_LABELS[step]}</span>
            </div>
          )}

          {step === "done" && (
            <div className={styles.statusWrap}>
              <span className={styles.doneIcon}>✓</span>
              <span className={styles.statusLabel}>Added to dashboard</span>
            </div>
          )}
        </div>

        {(step === "input" || step === "error") && (
          <div className={styles.footer}>
            <button className={styles.cancelBtn} onClick={onClose}>Cancel</button>
            <button
              className={styles.submitBtn}
              onClick={() => handleSubmit(false)}
              disabled={!name.trim()}
            >
              Validate &amp; Add
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
