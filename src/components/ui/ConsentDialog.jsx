import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ShieldCheck } from "lucide-react";
import { useAppState } from "../../state/AppState";
import styles from "./ConsentDialog.module.css";

const LATER_KEY = "xinna_consent_later";

function postponed() {
  try {
    return sessionStorage.getItem(LATER_KEY) === "1";
  } catch {
    return false;
  }
}

export default function ConsentDialog({ onOpenPrivacy, hidden }) {
  const { t } = useTranslation();
  const { state, setResearchConsent } = useAppState();
  const [later, setLater] = useState(postponed);
  const acceptRef = useRef(null);
  const open = Boolean(state.user && !state.user.guest && state.researchConsent == null && !later && !hidden);

  useEffect(() => {
    if (open && acceptRef.current) acceptRef.current.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") postpone();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;

  function postpone() {
    try {
      sessionStorage.setItem(LATER_KEY, "1");
    } catch {
      setLater(true);
    }
    setLater(true);
  }

  return (
    <div className={styles.backdrop}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="consent-title">
        <span className={styles.icon}><ShieldCheck size={26} strokeWidth={1.8} /></span>
        <h2 id="consent-title" className={styles.title}>{t("consent.title")}</h2>
        <p className={styles.text}>{t("consent.text")}</p>
        <ul className={styles.list}>
          {t("consent.points", { returnObjects: true }).map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
        <p className={styles.note}>{t("consent.note")}</p>
        <button type="button" className={styles.link} onClick={onOpenPrivacy}>{t("consent.more")}</button>
        <div className={styles.actions}>
          <button ref={acceptRef} type="button" className={styles.accept} onClick={() => setResearchConsent(true)}>{t("consent.accept")}</button>
          <button type="button" className={styles.decline} onClick={() => setResearchConsent(false)}>{t("consent.decline")}</button>
        </div>
        <button type="button" className={styles.later} onClick={postpone}>{t("consent.later")}</button>
      </div>
    </div>
  );
}
