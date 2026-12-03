"use client";

import { useEffect, useRef, useState } from "react";
import type { UserProfile } from "@/lib/types";
import styles from "./ProfileMenu.module.scss";

interface Props {
  user: UserProfile | null;
  onSignOut: () => void;
}

const PFP_STORAGE_KEY = "watchit-custom-pfp";

function resizeImageToDataUrl(file: File, maxSize = 160): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const ratio = Math.min(maxSize / img.width, maxSize / img.height, 1);
        canvas.width = Math.round(img.width * ratio);
        canvas.height = Math.round(img.height * ratio);
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(String(reader.result));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function ProfileMenu({ user, onSignOut }: Props) {
  const [open, setOpen] = useState(false);
  const [pfp, setPfp] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(PFP_STORAGE_KEY);
      if (saved) setPfp(saved);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      setPfp(dataUrl);
      localStorage.setItem(PFP_STORAGE_KEY, dataUrl);
    } catch {
      // ignore invalid image
    }
    e.target.value = "";
  };

  const handleRemovePhoto = () => {
    setPfp(null);
    try {
      localStorage.removeItem(PFP_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const initials = user?.initials ?? "PB";
  const name = user?.name ?? "Primark Buyer";
  const email = user?.email ?? "buyer@primark.com";
  const role = user?.role ?? "Buying & Licensing";

  return (
    <div className={styles.wrap} ref={wrapRef}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoUpload}
        style={{ display: "none" }}
      />

      <button
        type="button"
        className={styles.avatarBtn}
        onClick={() => setOpen((o) => !o)}
        aria-label="Account menu"
        title={`${name} (${email})`}
        style={pfp ? { padding: 0, overflow: "hidden" } : undefined}
      >
        {pfp ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={pfp} alt={name} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
        ) : (
          initials
        )}
      </button>

      {open && (
        <div className={styles.menu} role="menu">
          <div className={styles.profileHeader}>
            <div className={styles.avatarLarge} style={pfp ? { padding: 0, overflow: "hidden" } : undefined}>
              {pfp ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={pfp} alt={name} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
              ) : (
                initials
              )}
            </div>
            <div className={styles.profileInfo}>
              <div className={styles.profileName}>{name}</div>
              <div className={styles.profileEmail}>{email}</div>
              <span className={styles.roleChip}>{role}</span>
            </div>
          </div>

          <div className={styles.divider} />

          <button
            type="button"
            className={styles.signOutBtn}
            style={{ color: "var(--md-sys-color-on-surface)" }}
            onClick={() => fileInputRef.current?.click()}
          >
            <span className="material-symbols-rounded" style={{ fontSize: 18 }}>
              photo_camera
            </span>
            <span>{pfp ? "Change profile photo" : "Upload profile photo"}</span>
          </button>

          {pfp && (
            <button
              type="button"
              className={styles.signOutBtn}
              style={{ color: "var(--md-sys-color-on-surface-variant)" }}
              onClick={handleRemovePhoto}
            >
              <span className="material-symbols-rounded" style={{ fontSize: 18 }}>
                delete
              </span>
              <span>Remove photo</span>
            </button>
          )}

          <div className={styles.divider} />

          <div className={styles.metaRow}>
            <span className="material-symbols-rounded" style={{ fontSize: 16 }}>
              verified_user
            </span>
            <span>{user?.authenticated_via ?? "Firebase Auth"}</span>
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
