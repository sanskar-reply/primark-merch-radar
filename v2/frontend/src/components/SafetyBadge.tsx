"use client";

import { useState } from "react";
import styles from "./SafetyBadge.module.scss";

interface Props {
  reason: string | null;
}

export default function SafetyBadge({ reason }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <span
      className={styles.badge}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      aria-label="Safety advisory"
    >
      !
      {open && reason && (
        <span className={styles.tooltip}>{reason}</span>
      )}
    </span>
  );
}
