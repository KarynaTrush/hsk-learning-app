import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Volume2, VolumeX, X } from "lucide-react";
import { SPEECH_PROBLEM_EVENT, speakZh } from "../../lib/tts";
import styles from "./SpeechNotice.module.css";

const DISMISS_KEY = "xinna_speech_notice_dismissed";

function platformKey() {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (/Android/i.test(ua)) return "stepsAndroid";
  if (/iPhone|iPad|iPod/i.test(ua)) return "stepsIos";
  return "stepsOther";
}

export default function SpeechNotice() {
  const { t } = useTranslation();
  const [reason, setReason] = useState(null);

  useEffect(() => {
    const onProblem = (e) => {
      let dismissed = false;
      try {
        dismissed = sessionStorage.getItem(DISMISS_KEY) === "1";
      } catch {
        dismissed = false;
      }
      if (!dismissed) setReason(e.detail?.reason || "silent");
    };
    window.addEventListener(SPEECH_PROBLEM_EVENT, onProblem);
    return () => window.removeEventListener(SPEECH_PROBLEM_EVENT, onProblem);
  }, []);

  if (!reason) return null;

  function dismiss() {
    setReason(null);
    try {
      sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      return;
    }
  }

  return (
    <div className={styles.notice} role="status" aria-live="polite">
      <span className={styles.icon}>
        <VolumeX size={20} strokeWidth={1.9} />
      </span>
      <div className={styles.body}>
        <p className={styles.title}>{t("speechNotice.title")}</p>
        <p className={styles.text}>{t(reason === "no-voice" ? "speechNotice.noVoice" : "speechNotice.silent")}</p>
        <p className={styles.steps}>{t(`speechNotice.${platformKey()}`)}</p>
        <div className={styles.actions}>
          <button type="button" className={styles.test} onClick={() => speakZh("你好", 0.8)}>
            <Volume2 size={15} strokeWidth={2} />
            {t("speechNotice.test")}
          </button>
          <button type="button" className={styles.later} onClick={dismiss}>
            {t("speechNotice.dismiss")}
          </button>
        </div>
      </div>
      <button type="button" className={styles.close} onClick={dismiss} aria-label={t("speechNotice.dismiss")}>
        <X size={18} strokeWidth={1.9} />
      </button>
    </div>
  );
}
