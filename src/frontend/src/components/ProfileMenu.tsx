"use client";

import { useEffect, useRef, useState } from "react";
import type { UserProfile } from "@/lib/types";
import styles from "./ProfileMenu.module.scss";

interface Props {
  user: UserProfile | null;
  onSignOut: () => void;
}

export default function ProfileMenu({ user, onSignOut }: Props) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const initials = user?.initials ?? "PB";
  const name = user?.name ?? "Primark Buyer";
  const email = user?.email ?? "buyer@primark.com";
  const role = user?.role ?? "Buying & Licensing";

  return (
    <div className={styles.wrap} ref={wrapRef}>
      <button
        type="button"
        className={styles.avatarBtn}
        onClick={() => setOpen((o) => !o)}
        aria-label="Account menu"
        title={`${name} (${email})`}
      >
        {initials}
      </button>

      {open && (
        <div className={styles.menu} role="menu">
          <div className={styles.profileHeader}>
            <div className={styles.avatarLarge}>{initials}</div>
            <div className={styles.profileInfo}>
              <div className={styles.profileName}>{name}</div>
              <div className={styles.profileEmail}>{email}</div>
              <span className={styles.roleChip}>{role}</span>
            </div>
          </div>

          <div className={styles.divider} />

          <div className={styles.metaRow}>
            <span className="material-symbols-rounded" style={{ fontSize: 16 }}>
              verified_user
            </span>
            <span>{user?.authenticated_via ?? "Google Cloud IAP"}</span>
          </div>

          <div className={styles.divider} />

          <button
            type="button"
            className={styles.signOutBtn}
            onClick={() => {
              setOpen(false);
              onSignOut();
            }}
          >
            <span className="material-symbols-rounded" style={{ fontSize: 18 }}>
              logout
            </span>
            <span>Sign out</span>
          </button>
        </div>
      )}
    </div>
  );
}
