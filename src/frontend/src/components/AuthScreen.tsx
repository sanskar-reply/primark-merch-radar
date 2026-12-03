"use client";

import { useState } from "react";
import { isFirebaseConfigured, signInWithGoogleFirebase } from "@/lib/firebase";
import type { UserProfile } from "@/lib/types";
import styles from "./AuthScreen.module.scss";

interface Props {
  user: UserProfile | null;
  onAuthenticated: () => void;
}

export default function AuthScreen({ user, onAuthenticated }: Props) {
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const firebaseEnabled = isFirebaseConfigured();

  const handleContinue = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      if (firebaseEnabled) {
        const fbUser = await signInWithGoogleFirebase();
        if (!fbUser) {
          setAuthError("Sign-in cancelled. Please try again.");
          setSigningIn(false);
          return;
        }
      } else {
        await new Promise((r) => setTimeout(r, 260));
      }
      onAuthenticated();
    } catch (e) {
      setAuthError(e instanceof Error ? e.message : "Firebase sign-in failed");
      setSigningIn(false);
    }
  };

  return (
    <div className={styles.backdrop}>
      <div className={styles.shell}>
        <div className={styles.brandPane}>
          <div className={styles.brandTop}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/primark-logo.png" alt="Primark" className={styles.logo} />
            <span className={styles.productPill}>Watch.it</span>
          </div>

          <div className={styles.heroCopy}>
            <h1 className={styles.headline}>
              Cultural intelligence for faster high-street buying.
            </h1>
            <p className={styles.sub}>
              Real-time BigQuery Google Trends &amp; YouTube demand signals across UK, Ireland,
              Europe &amp; US — paired with cross-market spillover analytics and AI garment briefs.
            </p>
          </div>

          <div className={styles.featurePills}>
            <span>BigQuery Google Trends</span>
            <span>YouTube Velocity</span>
            <span>Market Spillover</span>
            <span>AI Garment Studio</span>
          </div>
        </div>

        <div className={styles.authPane}>
          <div className={styles.authHeader}>
            <h2 className={styles.authTitle}>Sign in to Watch.it</h2>
            <p className={styles.authSub}>
              Primark Buying &amp; Licensing Workspace
            </p>
          </div>

          {user && (
            <div className={styles.identityCard}>
              <div className={styles.identityAvatar}>{user.initials}</div>
              <div className={styles.identityMeta}>
                <div className={styles.identityName}>{user.name}</div>
                <div className={styles.identityEmail}>{user.email}</div>
              </div>
              <span className="material-symbols-rounded" style={{ color: "var(--md-ext-buy)", fontSize: 20 }}>
                verified
              </span>
            </div>
          )}

          {authError && (
            <div style={{ fontSize: 12, color: "var(--color-remove)", padding: "8px 12px", borderRadius: 10, background: "rgba(217, 48, 37, 0.1)" }}>
              {authError}
            </div>
          )}

          <button
            type="button"
            className={styles.ssoBtn}
            onClick={handleContinue}
            disabled={signingIn}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#FFFFFF" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z" />
              <path fill="#FFFFFF" opacity="0.9" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1C3.3 21.3 7.3 24 12 24z" />
              <path fill="#FFFFFF" opacity="0.85" d="M5.3 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.3C.5 8.2 0 10 0 12s.5 3.8 1.3 5.4l4-3.1z" />
              <path fill="#FFFFFF" opacity="0.95" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
            </svg>
            <span>
              {signingIn
                ? "Signing in…"
                : firebaseEnabled
                  ? "Sign in with Google (Firebase Auth)"
                  : "Continue (Local Preview)"}
            </span>
          </button>

          <div className={styles.securityNote}>
            <span className="material-symbols-rounded" style={{ fontSize: 16 }}>
              shield_lock
            </span>
            <span>
              {firebaseEnabled
                ? "Protected by Firebase Authentication · Verified ID Tokens"
                : "Local Preview Mode · Add NEXT_PUBLIC_FIREBASE_* for Google SSO"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
