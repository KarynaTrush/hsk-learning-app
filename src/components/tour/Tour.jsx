import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { PAD, placeTip } from "./placement";
import styles from "./Tour.module.css";

const STEPS = [
  { id: "welcome", target: null, glyph: "欢迎" },
  { id: "dashboard", target: "nav-dashboard", glyph: "主" },
  { id: "path", target: "nav-path", glyph: "路" },
  { id: "tones", target: "nav-tones", glyph: "声" },
  { id: "writing", target: "nav-writing", glyph: "写" },
  { id: "stories", target: "nav-stories", glyph: "书" },
  { id: "profile", target: "nav-profile", glyph: "我" },
  { id: "lang", target: "tour-lang", glyph: "语" },
  { id: "theme", target: "tour-theme", glyph: "明" },
  { id: "search", target: "tour-search", glyph: "查" },
  { id: "notify", target: "tour-notify", glyph: "醒" },
  { id: "account", target: "tour-account", glyph: "人" },
  { id: "help", target: "tour-help", glyph: "问" },
];

function findTarget(key) {
  return key ? document.querySelector(`[data-tour="${key}"]`) : null;
}

function isVisible(el) {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

function readRect(el) {
  const r = el.getBoundingClientRect();
  return { top: r.top, left: r.left, width: r.width, height: r.height, right: r.right, bottom: r.bottom };
}

export default function Tour({ open, onClose }) {
  const { t } = useTranslation();
  const [steps, setSteps] = useState(STEPS);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState(null);
  const [tip, setTip] = useState(null);
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });
  const tipRef = useRef(null);
  const nextRef = useRef(null);

  const step = steps[Math.min(index, steps.length - 1)];
  const last = index >= steps.length - 1;

  useLayoutEffect(() => {
    if (!open) return;
    setSteps(STEPS.filter((s) => !s.target || isVisible(findTarget(s.target))));
    setIndex(0);
    setTip(null);
  }, [open]);

  const close = useCallback(() => {
    onClose();
    const helpButton = document.querySelector('[data-tour="tour-help"]');
    if (helpButton) helpButton.focus({ preventScroll: true });
  }, [onClose]);

  const next = useCallback(() => {
    if (last) close();
    else setIndex((i) => i + 1);
  }, [last, close]);

  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  const updateRect = useCallback(() => {
    setViewport({ w: window.innerWidth, h: window.innerHeight });
    const el = findTarget(step?.target);
    setRect(el && isVisible(el) ? readRect(el) : null);
  }, [step]);

  useLayoutEffect(() => {
    if (!open) return undefined;
    const el = findTarget(step?.target);
    if (el) el.scrollIntoView({ block: "nearest", inline: "center" });
    updateRect();
    const timer = setTimeout(updateRect, 320);
    return () => clearTimeout(timer);
  }, [open, step, updateRect]);

  useLayoutEffect(() => {
    if (!open || !tipRef.current) return;
    const box = tipRef.current.getBoundingClientRect();
    setTip({ w: box.width, h: box.height });
  }, [open, index, steps, viewport.w]);

  useEffect(() => {
    if (!open) return undefined;
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(updateRect);
    };
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    };
  }, [open, updateRect]);

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  useEffect(() => {
    if (open && nextRef.current) nextRef.current.focus({ preventScroll: true });
  }, [open, index, tip]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        next();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        back();
      } else if (e.key === "Tab" && tipRef.current) {
        const items = tipRef.current.querySelectorAll("button");
        if (!items.length) return;
        const first = items[0];
        const lastItem = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          lastItem.focus();
        } else if (!e.shiftKey && document.activeElement === lastItem) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close, next, back]);

  if (!open || !step) return null;

  const pos = tip ? placeTip(rect, tip, viewport) : { side: "center", top: 0, left: 0, arrow: 0 };
  const vertical = pos.side === "left" || pos.side === "right";
  const arrowStyle = vertical ? { top: pos.arrow - 8 } : { left: pos.arrow - 8 };
  const percent = Math.round(((index + 1) / steps.length) * 100);

  return createPortal(
    <div className={styles.root} role="dialog" aria-modal="true" aria-label={t("tour.title")}>
      <div className={styles.shade} />
      {rect ? (
        <div
          className={styles.spot}
          style={{ top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 }}
        />
      ) : (
        <div className={styles.dim} />
      )}
      <div
        ref={tipRef}
        className={styles.tip}
        data-side={pos.side}
        style={{ top: pos.top, left: pos.left, visibility: tip ? "visible" : "hidden" }}
      >
        {pos.side !== "center" && <span className={styles.arrow} style={arrowStyle} />}
        <div className={styles.head}>
          <span className={`${styles.seal} ${step.glyph.length > 1 ? styles.sealWide : ""}`}>{step.glyph}</span>
          <h2 className={styles.title}>{t(`tour.steps.${step.id}.title`)}</h2>
          <button type="button" className={styles.close} onClick={close} aria-label={t("tour.close")}>
            <X size={18} strokeWidth={1.9} />
          </button>
        </div>
        <p className={styles.text}>{t(`tour.steps.${step.id}.text`)}</p>
        <div className={styles.progress}>
          <div className={styles.track}>
            <div className={styles.fill} style={{ width: `${percent}%` }} />
          </div>
          <span className={styles.counter}>{t("tour.progress", { current: index + 1, total: steps.length })}</span>
        </div>
        <div className={styles.actions}>
          {!last && (
            <button type="button" className={styles.skip} onClick={close}>
              {t("tour.skip")}
            </button>
          )}
          {index > 0 && (
            <button type="button" className={styles.back} onClick={back}>
              <ArrowLeft size={16} strokeWidth={2} />
              {t("tour.back")}
            </button>
          )}
          <button ref={nextRef} type="button" className={styles.next} onClick={next}>
            {last ? t("tour.done") : t("tour.next")}
            {!last && <ArrowRight size={16} strokeWidth={2} />}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
