import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Camera, Download, Eye, EyeOff, Flame, GraduationCap, KeyRound, LogOut, Monitor, Pencil, Trash2, User, Volume2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../state/AppState";
import * as authApi from "../../api/auth";
import { uploadAvatar } from "../../api/avatar";
import { DATE_LOCALES } from "../../i18n";
import StandardSwitch from "../../components/ui/StandardSwitch";
import { evaluateAchievements, rankIndex } from "../../lib/achievements";
import { passwordLevel, passwordScore } from "../../lib/passwordStrength";
import { speakZh, ttsSupported } from "../../lib/tts";
import { installMode, promptInstall, subscribeInstall } from "../../lib/pwa";
import ReminderSettings from "./ReminderSettings";
import { SEAL_CHOICES, proverbOfDay } from "../../data/proverbs";
import styles from "./Account.module.css";

function describeDevice() {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} · ${os}` : browser;
}

function Notice({ notice, section }) {
  if (!notice || notice.section !== section) return null;
  return <p className={notice.type === "ok" ? styles.noticeOk : styles.noticeError}>{notice.text}</p>;
}

export default function AccountScreen({ footer, onRetest, onOpenPrivacy }) {
  const { t, i18n } = useTranslation();
  const { state, updateProfile, changePassword, deleteAccount, logout, setStandard, setSeal, setResearchConsent, deleteResearchData } = useAppState();
  const lang = i18n.resolvedLanguage || "ru";
  const user = state.user || {};
  const isGuest = !user.id;

  const [name, setName] = useState(user.name || "");
  const [surname, setSurname] = useState(user.surname || "");
  const [newEmail, setNewEmail] = useState("");
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [lastSignIn, setLastSignIn] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [sealOpen, setSealOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState(null);
  const fileRef = useRef(null);

  useEffect(() => {
    if (isGuest) return;
    authApi.currentAuthUser().then((u) => setLastSignIn(u?.last_sign_in_at || null)).catch(() => {});
  }, [isGuest]);

  const say = (section, type, text) => setNotice({ section, type, text });
  const errorText = (err) => t(`auth.errors.${err?.code || "server_error"}`, { defaultValue: t("auth.errors.server_error") });

  async function run(section, fn, okText) {
    setBusy(section);
    setNotice(null);
    try {
      await fn();
      say(section, "ok", okText);
    } catch (err) {
      say(section, "error", errorText(err));
    } finally {
      setBusy("");
    }
  }

  async function onPickFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy("avatar");
    setNotice(null);
    try {
      const url = await uploadAvatar(user.id, file);
      await updateProfile({ avatarUrl: url });
      say("avatar", "ok", t("account.saved"));
    } catch (err) {
      const key = err?.message === "avatar_type" || err?.message === "avatar_size" ? `account.${err.message}` : "account.avatarFailed";
      say("avatar", "error", t(key));
    } finally {
      setBusy("");
    }
  }

  function onDelete() {
    if (window.confirm(t("account.deleteConfirm"))) {
      run("danger", deleteAccount, t("account.saved"));
    }
  }

  function exportData() {
    const { user: ignored, ...progress } = state;
    const payload = {
      app: "XINNA",
      exportedAt: new Date().toISOString(),
      profile: { name: user.name || "", surname: user.surname || "", email: user.email || "" },
      progress,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `xinna-progress-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    say("data", "ok", t("account.exported"));
  }

  const dateLocale = DATE_LOCALES[lang] || "ru-RU";
  const initial = user.name ? user.name[0].toUpperCase() : "安";
  const achievements = evaluateAchievements(state);
  const unlocked = achievements.filter((a) => a.unlocked);
  const rank = rankIndex(unlocked.length);
  const streak = state.streak?.count || 0;
  const since = state.startedAt ? new Date(state.startedAt).toLocaleDateString(dateLocale, { month: "long", year: "numeric" }) : null;
  const seal = state.sealHanzi || "福";
  const proverb = proverbOfDay();
  const level = passwordLevel(newPassword);
  const score = passwordScore(newPassword);
  const pwType = showPassword ? "text" : "password";
  const consent = state.researchConsent;
  const install = useSyncExternalStore(subscribeInstall, installMode, () => "none");

  function onDeleteResearch() {
    if (!window.confirm(t("account.deleteResearchConfirm"))) return;
    run("data", deleteResearchData, t("account.researchDeleted"));
  }

  const pwToggle = (
    <button type="button" className={styles.eye} onClick={() => setShowPassword((v) => !v)} aria-label={t(showPassword ? "account.hidePassword" : "account.showPassword")}>
      {showPassword ? <EyeOff size={16} strokeWidth={1.8} /> : <Eye size={16} strokeWidth={1.8} />}
    </button>
  );

  const personalCard = (
    <section className={styles.card}>
      <h3 className={styles.cardTitle}><span className={styles.cardIcon}><User size={16} strokeWidth={2} /></span>{t("account.personal")}</h3>
      <div className={styles.fieldRow}>
        <div className={styles.field}>
          <label className={styles.label}>{t("account.name")}</label>
          <input className={styles.input} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className={styles.field}>
          <label className={styles.label}>{t("account.surname")}</label>
          <input className={styles.input} value={surname} onChange={(e) => setSurname(e.target.value)} />
        </div>
      </div>
      <button
        type="button"
        className={styles.primary}
        disabled={busy === "personal"}
        onClick={() => run("personal", () => updateProfile({ name: name.trim(), surname: surname.trim() }), t("account.saved"))}
      >
        {t("account.save")}
      </button>
      <Notice notice={notice} section="personal" />
      <label className={styles.label}>{t("account.newEmail")} <span className={styles.labelHint}>· {user.email}</span></label>
      <div className={styles.inlineRow}>
        <input className={styles.input} type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder={user.email} />
        <button
          type="button"
          className={styles.primary}
          disabled={busy === "email" || !newEmail.includes("@")}
          onClick={() => run("email", () => authApi.changeEmail(newEmail.trim().toLowerCase()), t("account.emailSent"))}
        >
          {t("account.changeEmail")}
        </button>
      </div>
      <Notice notice={notice} section="email" />
    </section>
  );

  const passwordCard = (
    <section className={styles.card}>
      <h3 className={styles.cardTitle}><span className={styles.cardIcon}><KeyRound size={16} strokeWidth={2} /></span>{t("account.password")}</h3>
      <div className={styles.fieldRow}>
        <div className={styles.field}>
          <label className={styles.label}>{t("account.oldPassword")}</label>
          <div className={styles.pwWrap}>
            <input className={styles.input} type={pwType} autoComplete="current-password" value={oldPassword} onChange={(e) => setOldPassword(e.target.value)} />
          </div>
        </div>
        <div className={styles.field}>
          <label className={styles.label}>{t("account.newPassword")}</label>
          <div className={styles.pwWrap}>
            <input className={styles.input} type={pwType} autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            {pwToggle}
          </div>
        </div>
      </div>
      <div className={styles.strength} data-level={newPassword ? level : "none"}>
        <div className={styles.strengthBars}>
          {[1, 2, 3, 4].map((n) => (
            <span key={n} className={`${styles.strengthBar} ${n <= score ? styles.strengthOn : ""}`} />
          ))}
        </div>
        <span className={styles.strengthText}>{newPassword ? t(`account.strength.${level}`) : t("account.strength.hint")}</span>
      </div>
      <button
        type="button"
        className={styles.primary}
        disabled={busy === "password" || newPassword.length < 8 || !oldPassword}
        onClick={() =>
          run(
            "password",
            async () => {
              await changePassword(oldPassword, newPassword);
              setOldPassword("");
              setNewPassword("");
            },
            t("account.passwordChanged")
          )
        }
      >
        {t("account.changePassword")}
      </button>
      <Notice notice={notice} section="password" />
    </section>
  );

  const learningCard = (
    <section className={styles.card}>
      <h3 className={styles.cardTitle}><span className={styles.cardIcon}><GraduationCap size={16} strokeWidth={2} /></span>{t("account.learning")}</h3>
      <div className={styles.badgesHead}>
        <span className={styles.label}>{t("account.badges")}</span>
        <span className={styles.badgesCount}>{unlocked.length} / {achievements.length}</span>
      </div>
      <div className={styles.badges}>
        {unlocked.length === 0 && <p className={styles.hint}>{t("account.noBadges")}</p>}
        {unlocked.slice(0, 9).map((a) => (
          <span key={a.id} className={styles.badge} style={{ color: a.color, borderColor: `${a.color}66`, backgroundColor: `${a.color}12` }} title={t(`achievements.${a.id}.title`, { defaultValue: a.id })}>
            {a.hanzi}
          </span>
        ))}
      </div>
      <p className={styles.hint}>
        {state.placementResult
          ? t("pt.retake.cardLast", {
              level: state.placementResult.level,
              date: new Date(state.placementResult.at).toLocaleDateString(dateLocale, { day: "numeric", month: "long", year: "numeric" }),
            })
          : t("pt.retake.cardNone")}
      </p>
      <button type="button" className={styles.secondary} onClick={onRetest}>{t("pt.retake.cardBtn")}</button>
      {!isGuest && <ReminderSettings />}
      <div className={styles.standardRow}>
        <span className={styles.label}>{t("standard.title")}</span>
        <StandardSwitch value={state.hskStandard || "2.0"} onChange={setStandard} t={t} />
      </div>
    </section>
  );

  const deviceCard = (
    <section className={`${styles.card} ${styles.dangerCard}`}>
      <h3 className={styles.cardTitle}><span className={styles.cardIcon}><Monitor size={16} strokeWidth={2} /></span>{t("account.sessions")}</h3>
      {!isGuest && (
        <div className={styles.device}>
          <Monitor size={18} strokeWidth={1.7} />
          <div>
            <p className={styles.deviceName}>{describeDevice()}</p>
            <p className={styles.hint}>
              {t("account.thisDevice")}
              {lastSignIn ? ` · ${t("account.lastSignIn", { date: new Date(lastSignIn).toLocaleString(dateLocale) })}` : ""}
            </p>
          </div>
        </div>
      )}
      {!isGuest && (
        <>
          <div className={styles.consentRow}>
            <div className={styles.consentText}>
              <p className={styles.deviceName}>{t("account.research")}</p>
              <p className={styles.hint}>{t(consent === true ? "account.researchOn" : consent === false ? "account.researchOff" : "account.researchUnset")}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={consent === true}
              aria-label={t("account.research")}
              className={styles.switch}
              data-on={consent === true}
              onClick={() => setResearchConsent(consent !== true)}
            >
              <span className={styles.switchKnob} />
            </button>
          </div>
          <div className={styles.linkRow}>
            <button type="button" className={styles.linkBtn} onClick={onOpenPrivacy}>{t("account.privacyLink")}</button>
            <button type="button" className={styles.linkBtn} onClick={onDeleteResearch}>{t("account.deleteResearch")}</button>
          </div>
        </>
      )}
      {install === "prompt" && (
        <button type="button" className={styles.secondary} onClick={promptInstall}>
          <Download size={15} /> {t("account.install")}
        </button>
      )}
      {install === "ios" && <p className={styles.hint}>{t("account.installIos")}</p>}
      {install === "installed" && <p className={styles.hint}>{t("account.installed")}</p>}
      <div className={styles.btnRow}>
        {!isGuest && (
          <button type="button" className={styles.secondary} disabled={busy === "sessions"} onClick={() => run("sessions", authApi.signOutOthers, t("account.signedOutOthers"))}>
            <Monitor size={15} /> {t("account.signOutOthers")}
          </button>
        )}
        {!isGuest && (
          <button type="button" className={styles.secondary} onClick={exportData}>
            <Download size={15} /> {t("account.export")}
          </button>
        )}
        <button type="button" className={styles.secondary} onClick={logout}>
          <LogOut size={15} /> {t("account.logout")}
        </button>
        {!isGuest && (
          <button type="button" className={styles.destructive} disabled={busy === "danger"} onClick={onDelete}>
            <Trash2 size={15} /> {t("account.delete")}
          </button>
        )}
      </div>
      <Notice notice={notice} section="sessions" />
      <Notice notice={notice} section="data" />
      <Notice notice={notice} section="danger" />
    </section>
  );

  return (
    <div className={styles.container}>
      <div className={styles.heroCard}>
        <div className={styles.identity}>
          <div className={styles.avatarWrap}>
            <div className={styles.avatar}>{user.avatarUrl ? <img src={user.avatarUrl} alt="" /> : <span>{initial}</span>}</div>
            {!isGuest && (
              <>
                <button type="button" className={styles.avatarEdit} onClick={() => fileRef.current?.click()} disabled={busy === "avatar"} aria-label={t("account.upload")}>
                  <Camera size={14} strokeWidth={2} />
                </button>
                <input ref={fileRef} type="file" accept="image/*" hidden onChange={onPickFile} />
              </>
            )}
          </div>
          <div className={styles.heroText}>
            <h2 className={styles.heroName}>{[user.name, user.surname].filter(Boolean).join(" ") || t("account.guest")}</h2>
            <p className={styles.heroMail}>{user.email || t("account.noEmail")}</p>
            <div className={styles.chips}>
              <span className={styles.chip}>{t(`goals.rank.${rank}`)}</span>
              <span className={styles.chip}><Flame size={13} strokeWidth={2} />{t("account.streak", { count: streak })}</span>
              {since && <span className={styles.chip}>{t("account.since", { date: since })}</span>}
            </div>
            <Notice notice={notice} section="avatar" />
          </div>
        </div>

        <div className={styles.sealBox}>
          <button type="button" className={styles.seal} onClick={() => setSealOpen((v) => !v)} aria-label={t("account.sealChange")} aria-expanded={sealOpen}>
            <span>{seal}</span>
            <span className={styles.sealEdit}><Pencil size={11} strokeWidth={2.2} /></span>
          </button>
          <span className={styles.sealCaption}>{t("account.seal")}</span>
          {sealOpen && (
            <div className={styles.sealPicker} role="listbox" aria-label={t("account.sealChange")}>
              {SEAL_CHOICES.map((h) => (
                <button
                  key={h}
                  type="button"
                  role="option"
                  aria-selected={h === seal}
                  className={`${styles.sealOption} ${h === seal ? styles.sealOptionActive : ""}`}
                  onClick={() => {
                    setSeal(h);
                    setSealOpen(false);
                  }}
                >
                  {h}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className={styles.proverb}>
          <p className={styles.proverbKicker}>{t("account.proverb")}</p>
          <p className={styles.proverbZh}>
            {proverb.zh}
            {ttsSupported() && (
              <button type="button" className={styles.proverbSpeak} onClick={() => speakZh(proverb.zh, 0.8)} aria-label="audio">
                <Volume2 size={15} strokeWidth={1.9} />
              </button>
            )}
          </p>
          <p className={styles.proverbPy}>{proverb.py}</p>
          <p className={styles.proverbText}>{proverb[lang] || proverb.en}</p>
        </div>
      </div>

      {isGuest && <p className={styles.guestNotice}>{t("account.guestNotice")}</p>}

      {isGuest ? (
        <div className={styles.gridSingle}>
          {learningCard}
          {deviceCard}
        </div>
      ) : (
        <div className={styles.grid}>
          <div className={styles.col}>
            {personalCard}
            {passwordCard}
          </div>
          <div className={styles.col}>
            {learningCard}
            {deviceCard}
          </div>
        </div>
      )}
      {footer && <div className="md:hidden">{footer}</div>}
    </div>
  );
}