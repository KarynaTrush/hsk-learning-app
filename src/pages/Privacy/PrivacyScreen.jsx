import React from "react";
import { useTranslation } from "react-i18next";
import { ShieldCheck } from "lucide-react";
import styles from "./Privacy.module.css";

const CONTACT_EMAIL = "";
const VERSION_DATE = "2026-11-29";
const DATE_LOCALES = { ru: "ru-RU", pl: "pl-PL", en: "en-GB" };

export default function PrivacyScreen() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage || "ru";
  const sections = t("privacy.sections", { returnObjects: true });
  const date = new Date(VERSION_DATE).toLocaleDateString(DATE_LOCALES[lang] || "ru-RU", { day: "numeric", month: "long", year: "numeric" });

  return (
    <div className={styles.container}>
      <div className={styles.hero}>
        <span className={styles.icon}><ShieldCheck size={28} strokeWidth={1.8} /></span>
        <div>
          <h2 className={styles.title}>{t("privacy.title")}</h2>
          <p className={styles.version}>{t("privacy.version", { date })}</p>
        </div>
      </div>
      <p className={styles.intro}>{t("privacy.intro")}</p>
      <div className={styles.grid}>
        {Array.isArray(sections) &&
          sections.map((section) => (
            <section key={section.title} className={styles.card}>
              <h3 className={styles.cardTitle}>{section.title}</h3>
              {section.text && <p className={styles.text}>{section.text}</p>}
              {Array.isArray(section.items) && (
                <ul className={styles.list}>
                  {section.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        <section className={styles.card}>
          <h3 className={styles.cardTitle}>{t("privacy.contactTitle")}</h3>
          <p className={styles.text}>{t("privacy.contactText")}</p>
          {CONTACT_EMAIL && <a className={styles.mail} href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>}
        </section>
      </div>
    </div>
  );
}
