import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../state/AppState";
import { currentSubscription, disableReminders, enableReminders, reminderEnvironment, updateReminders } from "../../lib/push";
import styles from "./Account.module.css";

const HOUR_KEY = "xinna_reminder_hour";
const HOURS = Array.from({ length: 16 }, (_, i) => i + 7);

function savedHour() {
  try {
    const value = Number(localStorage.getItem(HOUR_KEY));
    return value >= 0 && value <= 23 && localStorage.getItem(HOUR_KEY) !== null ? value : 19;
  } catch {
    return 19;
  }
}

export default function ReminderSettings() {
  const { t, i18n } = useTranslation();
  const { state } = useAppState();
  const userId = state.user?.id;
  const lang = i18n.resolvedLanguage || "ru";
  const environment = reminderEnvironment();
  const [on, setOn] = useState(false);
  const [hour, setHour] = useState(savedHour);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!userId || environment !== "ready") return undefined;
    let alive = true;
    currentSubscription().then((subscription) => {
      if (!alive) return;
      setOn(Boolean(subscription));
      if (subscription) updateReminders({ userId, hour: savedHour(), lang }).catch(() => {});
    });
    return () => {
      alive = false;
    };
  }, [userId, environment, lang]);

  if (!userId || state.user?.guest) return null;
  if (environment === "not-configured" || environment === "unsupported") return null;

  async function toggle() {
    setBusy(true);
    setMessage("");
    try {
      if (on) {
        await disableReminders();
        setOn(false);
      } else {
        const result = await enableReminders({ userId, hour, lang });
        if (result === "denied") setMessage(t("reminders.denied"));
        else setOn(true);
      }
    } catch (error) {
      console.warn("reminders:", error);
      setMessage(t("reminders.error"));
    } finally {
      setBusy(false);
    }
  }

  async function changeHour(value) {
    setHour(value);
    try {
      localStorage.setItem(HOUR_KEY, String(value));
    } catch {
      setMessage("");
    }
    if (!on) return;
    try {
      await updateReminders({ userId, hour: value, lang });
    } catch (error) {
      console.warn("reminders:", error);
      setMessage(t("reminders.error"));
    }
  }

  if (environment === "ios-install") {
    return (
      <div className={styles.reminderBox}>
        <p className={styles.deviceName}>{t("reminders.title")}</p>
        <p className={styles.hint}>{t("reminders.iosInstall")}</p>
      </div>
    );
  }

  if (environment === "denied") {
    return (
      <div className={styles.reminderBox}>
        <p className={styles.deviceName}>{t("reminders.title")}</p>
        <p className={styles.hint}>{t("reminders.denied")}</p>
      </div>
    );
  }

  return (
    <div className={styles.reminderBox}>
      <div className={styles.consentRow}>
        <div className={styles.consentText}>
          <p className={styles.deviceName}>{t("reminders.title")}</p>
          <p className={styles.hint}>{t(on ? "reminders.on" : "reminders.off")}</p>
        </div>
        <button type="button" role="switch" aria-checked={on} aria-label={t("reminders.title")} className={styles.switch} data-on={on} disabled={busy} onClick={toggle}>
          <span className={styles.switchKnob} />
        </button>
      </div>
      {on && (
        <label className={styles.hourRow}>
          <span className={styles.label}>{t("reminders.hour")}</span>
          <select className={`${styles.input} ${styles.hourSelect}`} value={hour} onChange={(e) => changeHour(Number(e.target.value))}>
            {HOURS.map((h) => (
              <option key={h} value={h}>{`${String(h).padStart(2, "0")}:00`}</option>
            ))}
          </select>
        </label>
      )}
      {message && <p className={styles.noticeError}>{message}</p>}
    </div>
  );
}