import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createCard, reviewCard } from "../lib/srs";
import { posteriorOf, wordPrior } from "../lib/prior";
import { vocabByHanzi, vocabByNode } from "../data/vocab";
import { PATH_NODES, nodesBeforeLevel, firstNodeOfLevel } from "../data/path";
import { NODE_SCHEME, STAR_SCALE, migrateProgress, frontierNodeId } from "../lib/progress";
import { isPass } from "../lib/writingScore";
import { enqueueAnswer, enqueueRecommendations, flushQueue, clearQueue } from "../api/eventQueue";
import { supabase } from "../api/supabase";
import * as authApi from "../api/auth";
import * as profileApi from "../api/profile";
import * as progressApi from "../api/progress";

const STORAGE_KEY = "xinna_state";
const STATE_AT_KEY = "xinna_state_at";
const THEME_KEY = "xinna_theme";

function dateKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function todayKey() {
  return dateKey();
}

function yesterdayKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return dateKey(d);
}

export function defaultState() {
  return {
    user: null,
    theme: localStorage.getItem(THEME_KEY) || "light",
    placementDone: false,
    hskLevel: 1,
    targetHsk: 1,
    startedAt: null,
    streak: { count: 0, lastDate: null },
    daily: { date: todayKey(), lesson: false, srs: false, tones: false },
    nodeScheme: NODE_SCHEME,
    starScale: STAR_SCALE,
    completedNodeIds: [],
    activeNodeId: 1,
    practiceHanzis: null,
    words: {},
    mistakes: [],
    toneScores: { 1: [], 2: [], 3: [], 4: [] },
    minutesThisWeek: 0.4,
    stats: { answers: 0, correct: 0 },
    skills: {},
    readStories: [],
    hskStandard: "2.0",
    sealHanzi: "福",
    researchConsent: null,
    researchConsentAt: null,
    activityLog: {},
    writingStats: {},
    grammarStats: {},
    plan: { newWords: 10, reviews: 20, minutes: 15, tones: 3, writes: 2 },
    studyLog: {},
    wordsLog: {},
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    return { ...defaultState(), ...migrateProgress(JSON.parse(raw)) };
  } catch {
    return defaultState();
  }
}

function bumpStreak(state) {
  const today = todayKey();
  const streak = { ...(state.streak || { count: 0, lastDate: null }) };
  if (streak.lastDate === today) return streak;
  if (streak.lastDate === yesterdayKey()) streak.count = (streak.count || 0) + 1;
  else streak.count = 1;
  streak.lastDate = today;
  return streak;
}

function bumpStats(stats, correct) {
  const base = stats || { answers: 0, correct: 0 };
  return { answers: base.answers + 1, correct: base.correct + (correct ? 1 : 0) };
}

function bumpSkill(skills, skill, correct) {
  const base = skills || {};
  const prev = base[skill] || { answers: 0, correct: 0 };
  return { ...base, [skill]: { answers: prev.answers + 1, correct: prev.correct + (correct ? 1 : 0) } };
}

function addActivity(log, field, n = 1) {
  if (!field || !n) return log || {};
  const key = todayKey();
  const day = { ...((log || {})[key] || {}) };
  day[field] = (day[field] || 0) + n;
  return { ...(log || {}), [key]: day };
}

function logWords(s, words) {
  return { ...(s.wordsLog || {}), [todayKey()]: Object.keys(words).length };
}

function cardPrior(state, hanzi) {
  const word = vocabByHanzi(hanzi);
  return wordPrior(posteriorOf(state.placementResult), word ? word.hsk : null);
}

function placementRecord({ level, confidence, asked, posterior }) {
  const record = { level, confidence, asked, at: new Date().toISOString() };
  if (Array.isArray(posterior)) record.posterior = posterior.map((p) => Math.round(p * 10000) / 10000);
  return record;
}

function ensureDaily(state) {
  const today = todayKey();
  if (state.daily?.date === today) return state.daily;
  return { date: today, lesson: false, srs: false, tones: false };
}

const Ctx = createContext(null);

export function AppStateProvider({ children }) {
  const [state, setState] = useState(() => {
    const s = loadState();
    s.daily = ensureDaily(s);
    return s;
  });
  const [authReady, setAuthReady] = useState(!supabase);
  const [syncStatus, setSyncStatus] = useState("idle");
  const [retryTick, setRetryTick] = useState(0);
  const [recovery, setRecovery] = useState(() => /type=recovery/.test(`${window.location.hash}${window.location.search}`));

  const bootLocalAt = useRef(Number(localStorage.getItem(STATE_AT_KEY) || 0));
  const lastPushed = useRef("");
  const lastProfileSync = useRef("");
  const syncBlocked = useRef(false);
  const lastCloudAt = useRef(0);
  const userRef = useRef(state.user);
  userRef.current = state.user;
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    localStorage.setItem(STATE_AT_KEY, String(Date.now()));
  }, [state]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", state.theme === "dark");
    localStorage.setItem(THEME_KEY, state.theme);
  }, [state.theme]);

  const resetLocalState = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(STATE_AT_KEY);
    lastPushed.current = "";
    lastProfileSync.current = "";
    syncBlocked.current = false;
    setState(defaultState());
    localStorage.setItem("hsk_current_screen", "auth");
  }, []);

  const hydrate = useCallback(async (authUser, { preferLocalAt = 0 } = {}) => {
    const [profile, progress] = await Promise.all([
      profileApi.fetchProfile(authUser.id).catch(() => null),
      progressApi.loadProgress(authUser.id),
    ]);
    const cloudState = progress?.state && Object.keys(progress.state).length ? migrateProgress(progress.state) : null;
    const cloudAt = progress?.updated_at ? new Date(progress.updated_at).getTime() : 0;
    lastCloudAt.current = cloudAt;
    const local = loadState();

    const useLocal = preferLocalAt > 0 && local.user?.id === authUser.id && preferLocalAt > cloudAt;
    const base = useLocal ? local : { ...defaultState(), ...(cloudState || {}) };

    const next = {
      ...base,
      user: {
        id: authUser.id,
        email: authUser.email || "",
        name: profile?.display_name || "",
        surname: profile?.surname || "",
        avatarUrl: profile?.avatar_url || "",
        guest: false,
      },
      startedAt: base.startedAt || authUser.created_at || new Date().toISOString(),
      placementDone: Boolean(base.placementDone || cloudState || profile?.placement_done),
      researchConsent: typeof profile?.research_consent === "boolean" ? profile.research_consent : base.researchConsent ?? null,
      researchConsentAt: profile?.research_consent_at || base.researchConsentAt || null,
    };
    next.daily = ensureDaily(next);
    next.streak = bumpStreak(next);
    syncBlocked.current = false;
    lastPushed.current = "";
    setState(next);
  }, []);

  async function hydrateOrThrow(user) {
    try {
      await hydrate(user);
    } catch (e) {
      console.warn("Не удалось загрузить данные после входа:", e);
      const err = new authApi.AuthError("server_error");
      err.detail = ["после входа", e?.code, e?.message].filter(Boolean).join(" | ");
      throw err;
    }
  }

  useEffect(() => {
    if (!supabase) return undefined;
    let cancelled = false;

    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const session = data?.session;
        if (!session) {
          if (loadState().user?.id) resetLocalState();
        } else {
          await hydrate(session.user, { preferLocalAt: bootLocalAt.current });
        }
      } catch (e) {
        console.warn("Не удалось загрузить данные из Supabase:", e);
        syncBlocked.current = true;
        setSyncStatus("error");
      } finally {
        if (!cancelled) setAuthReady(true);
      }
    })();

    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      if (event === "SIGNED_OUT") {
        setTimeout(() => {
          if (userRef.current?.id) resetLocalState();
        }, 0);
      }
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const u = state.user;
    if (!supabase || !authReady || !u?.id || u.guest || syncBlocked.current) return undefined;
    const { user, ...rest } = state;
    const json = JSON.stringify(rest);
    if (json === lastPushed.current) return undefined;

    const timer = setTimeout(async () => {
      setSyncStatus("saving");
      try {
        const savedAt = await progressApi.saveProgress(u.id, rest);
        lastCloudAt.current = new Date(savedAt).getTime();
        lastPushed.current = json;
        const meta = JSON.stringify([rest.hskLevel, rest.targetHsk, rest.placementDone]);
        if (meta !== lastProfileSync.current) {
          await profileApi.updateProfile(u.id, {
            hsk_level: rest.hskLevel,
            target_hsk: rest.targetHsk,
            placement_done: rest.placementDone,
          });
          lastProfileSync.current = meta;
        }
        setSyncStatus("idle");
      } catch (e) {
        console.warn("Не удалось сохранить прогресс:", e);
        setSyncStatus("error");
        setTimeout(() => setRetryTick((n) => n + 1), 8000);
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [state, authReady, retryTick]);

  useEffect(() => {
    const id = state.user?.id;
    if (!supabase || !id || state.user?.guest) return undefined;
    let busy = false;
    const isClean = () => {
      const { user, ...rest } = stateRef.current;
      return JSON.stringify(rest) === lastPushed.current;
    };
    const check = async () => {
      if (busy || document.visibilityState !== "visible" || syncBlocked.current || !isClean()) return;
      busy = true;
      try {
        const progress = await progressApi.loadProgress(id);
        const at = progress?.updated_at ? new Date(progress.updated_at).getTime() : 0;
        if (!progress?.state || !Object.keys(progress.state).length || at <= lastCloudAt.current) return;
        if (!isClean()) return;
        const adopted = { ...defaultState(), ...migrateProgress(progress.state), user: stateRef.current.user };
        adopted.daily = ensureDaily(adopted);
        const { user, ...adoptedRest } = adopted;
        lastPushed.current = JSON.stringify(adoptedRest);
        lastCloudAt.current = at;
        setState(adopted);
      } catch (e) {
        console.warn("Не удалось обновить прогресс из облака:", e);
      } finally {
        busy = false;
      }
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [state.user?.id, state.user?.guest]);

  useEffect(() => {
    const id = state.user?.id;
    if (!supabase || !id || state.user?.guest) return undefined;
    const run = () => flushQueue(id).catch(() => {});
    run();
    const timer = setInterval(run, 30000);
    window.addEventListener("online", run);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", run);
    };
  }, [state.user?.id, state.user?.guest]);

  function logEvent(hanzi, correct, source, responseMs = null, meta = {}) {
    const u = userRef.current;
    if (!supabase || !u?.id || u.guest || syncBlocked.current || stateRef.current.researchConsent !== true) return;
    enqueueAnswer(u.id, { hanzi, correct, source, responseMs, type: meta.type, skill: meta.skill, lessonId: meta.lessonId, policy: meta.policy, createdAt: new Date().toISOString() });
    flushQueue(u.id).catch((e) => console.warn("event queue:", e));
  }

  const api = useMemo(() => ({
    state,

    async register({ name, email, password }) {
      const { user } = await authApi.signUp({ name, email, password });
      await hydrateOrThrow(user);
    },
    async signIn({ email, password }) {
      const { user } = await authApi.signIn({ email, password });
      await hydrateOrThrow(user);
    },
    login(user) {
      setState((s) => ({
        ...s,
        user: { name: user?.name || s.user?.name || "", email: user?.email || "", guest: true },
        startedAt: s.startedAt || new Date().toISOString(),
        streak: bumpStreak(s),
      }));
    },
    async logout() {
      resetLocalState();
      await authApi.signOut();
    },
    async updateProfile(patch) {
      setState((s) => ({ ...s, user: { ...s.user, ...patch } }));
      const u = userRef.current;
      if (!supabase || !u?.id) return;
      const cols = {};
      if ("name" in patch) cols.display_name = patch.name;
      if ("surname" in patch) cols.surname = patch.surname;
      if ("ui_language" in patch) cols.ui_language = patch.ui_language;
      if ("avatarUrl" in patch) cols.avatar_url = patch.avatarUrl;
      if (Object.keys(cols).length) {
        try {
          await profileApi.updateProfile(u.id, cols);
        } catch (e) {
          console.warn("profiles:", e);
        }
      }
    },
    async changePassword(oldPassword, newPassword) {
      await authApi.changePassword({ email: userRef.current?.email, oldPassword, newPassword });
    },
    async deleteAccount() {
      await authApi.deleteAccount();
      resetLocalState();
    },

    recordPlacementAnswer({ hanzi, correct, ms, type, level, retake = false }) {
      logEvent(hanzi, correct, "placement", ms, { type, skill: "placement", policy: `${retake ? "retake-" : ""}placement-L${level}` });
    },
    savePlacementResult({ level, confidence, asked, posterior }) {
      setState((s) => ({ ...s, placementResult: placementRecord({ level, confidence, asked, posterior }) }));
    },
    applyPlacementRetake({ level, confidence, asked, posterior }) {
      const wanted = level === 0 ? 0 : Math.min(6, level + 1);
      const maxLevel = PATH_NODES.length ? Math.max(...PATH_NODES.map((n) => n.level)) : 1;
      const startLevel = Math.min(wanted, maxLevel);
      const target = firstNodeOfLevel(startLevel);
      setState((s) => {
        const index = (id) => PATH_NODES.findIndex((n) => n.id === id);
        const forward = index(target) > index(s.activeNodeId);
        const result = placementRecord({ level, confidence, asked, posterior });
        if (!forward) return { ...s, placementResult: result };
        return {
          ...s,
          placementResult: result,
          hskLevel: Math.max(s.hskLevel || 1, Math.max(1, level)),
          targetHsk: Math.max(s.targetHsk || 1, Math.min(6, Math.max(1, startLevel))),
          activeNodeId: target,
          completedNodeIds: [...new Set([...(s.completedNodeIds || []), ...nodesBeforeLevel(startLevel)])],
          streak: bumpStreak(s),
        };
      });
    },
    completePlacementLevel({ level, confidence, asked, posterior }) {
      const wanted = level === 0 ? 0 : Math.min(6, level + 1);
      const maxLevel = PATH_NODES.length ? Math.max(...PATH_NODES.map((n) => n.level)) : 1;
      const startLevel = Math.min(wanted, maxLevel);
      const completedNodeIds = startLevel === 0 ? [] : nodesBeforeLevel(startLevel);
      const activeNodeId = firstNodeOfLevel(startLevel);
      const targetHsk = Math.min(6, Math.max(1, startLevel));
      setState((s) => ({
        ...s,
        placementDone: true,
        hskLevel: Math.max(1, level),
        targetHsk,
        activeNodeId,
        completedNodeIds,
        placementResult: placementRecord({ level, confidence, asked, posterior }),
        startedAt: s.startedAt || new Date().toISOString(),
        streak: bumpStreak(s),
      }));
      return { level, startLevel, wanted };
    },
    completePlacement(correctCount, total) {
      const ratio = correctCount / total;
      const hskLevel = ratio >= 0.85 ? 3 : ratio >= 0.5 ? 2 : 1;
      const startAtBasics = ratio < 0.25;
      const completedNodeIds = startAtBasics ? [] : nodesBeforeLevel(hskLevel);
      const activeNodeId = firstNodeOfLevel(startAtBasics ? 0 : hskLevel);
      const targetHsk = Math.min(6, hskLevel + 1);
      setState((s) => ({
        ...s,
        placementDone: true,
        hskLevel,
        targetHsk,
        activeNodeId,
        completedNodeIds,
        startedAt: s.startedAt || new Date().toISOString(),
        streak: bumpStreak(s),
      }));
      return { hskLevel, targetHsk };
    },
    openLesson(nodeId, practiceHanzis = null) {
      setState((s) => ({ ...s, activeNodeId: nodeId, practiceHanzis }));
    },
    recordAnswer(hanzi, correct, responseMs = null, meta = {}) {
      setState((s) => {
        const prev = s.words[hanzi] || createCard(hanzi, { category: vocabByHanzi(hanzi)?.category, prior: cardPrior(s, hanzi) });
        const words = { ...s.words, [hanzi]: reviewCard(prev, correct ? 4 : 1) };
        let mistakes = [...(s.mistakes || [])];
        if (!correct) {
          const i = mistakes.findIndex((m) => m.hanzi === hanzi);
          if (i >= 0) mistakes[i] = { ...mistakes[i], count: mistakes[i].count + 1, lastAt: Date.now() };
          else mistakes.push({ hanzi, count: 1, lastAt: Date.now() });
        }
        return { ...s, words, mistakes, stats: bumpStats(s.stats, correct), skills: meta.skill ? bumpSkill(s.skills, meta.skill, correct) : s.skills, activityLog: addActivity(s.activityLog, s.words[hanzi] ? null : "words"), wordsLog: logWords(s, words), streak: bumpStreak(s) };
      });
      logEvent(hanzi, correct, "lesson", responseMs, meta);
    },
    touchWord(hanzi, correct) {
      setState((s) => {
        const prev = s.words[hanzi] || createCard(hanzi, { category: vocabByHanzi(hanzi)?.category, prior: cardPrior(s, hanzi) });
        const words = { ...s.words, [hanzi]: reviewCard(prev, correct ? 4 : 1) };
        const mistakes = [...(s.mistakes || [])];
        if (!correct) {
          const i = mistakes.findIndex((m) => m.hanzi === hanzi);
          if (i >= 0) mistakes[i] = { ...mistakes[i], count: mistakes[i].count + 1, lastAt: Date.now() };
          else mistakes.push({ hanzi, count: 1, lastAt: Date.now() });
        }
        return { ...s, words, mistakes, activityLog: addActivity(s.activityLog, s.words[hanzi] ? null : "words"), wordsLog: logWords(s, words), streak: bumpStreak(s) };
      });
    },
    recordExercise({ ref, correct, ms = null, type, skill, lessonId = null, policy = null }) {
      setState((s) => ({
        ...s,
        stats: bumpStats(s.stats, correct),
        skills: bumpSkill(s.skills, skill, correct),
        streak: bumpStreak(s),
      }));
      logEvent(ref, correct, "lesson", ms, { type, skill, lessonId, policy });
    },
    completeLesson(nodeId) {
      const words = vocabByNode(nodeId);
      setState((s) => {
        const nextWords = { ...s.words };
        for (const w of words) {
          if (!nextWords[w.hanzi]) nextWords[w.hanzi] = createCard(w.hanzi, { category: w.category, prior: cardPrior(s, w.hanzi) });
        }
        const added = words.filter((w) => !s.words[w.hanzi]).length;
        const completed = new Set(s.completedNodeIds);
        completed.add(nodeId);
        const daily = { ...ensureDaily(s), lesson: true };
        return {
          ...s,
          words: nextWords,
          wordsLog: logWords(s, nextWords),
          activityLog: addActivity(addActivity(s.activityLog, "lessons"), "words", added),
          completedNodeIds: [...completed],
          activeNodeId: frontierNodeId(completed),
          practiceHanzis: null,
          daily,
          minutesThisWeek: (s.minutesThisWeek || 0) + 0.25,
          streak: bumpStreak(s),
        };
      });
    },
    reviewResult(hanzi, know) {
      setState((s) => {
        const prev = s.words[hanzi] || createCard(hanzi, { prior: cardPrior(s, hanzi) });
        const words = { ...s.words, [hanzi]: reviewCard(prev, know ? 5 : 1) };
        let mistakes = [...(s.mistakes || [])];
        if (!know) {
          const i = mistakes.findIndex((m) => m.hanzi === hanzi);
          if (i >= 0) mistakes[i] = { ...mistakes[i], count: mistakes[i].count + 1, lastAt: Date.now() };
          else mistakes.push({ hanzi, count: 1, lastAt: Date.now() });
        }
        const daily = { ...ensureDaily(s), srs: true };
        return { ...s, words, mistakes, daily, stats: bumpStats(s.stats, know), activityLog: addActivity(s.activityLog, "reviews"), wordsLog: logWords(s, words), streak: bumpStreak(s) };
      });
      logEvent(hanzi, know, "review");
    },
    dismissMistake(hanzi) {
      setState((s) => ({
        ...s,
        mistakes: (s.mistakes || []).filter((m) => m.hanzi !== hanzi),
      }));
    },
    markTodo(key) {
      setState((s) => ({ ...s, daily: { ...ensureDaily(s), [key]: !s.daily?.[key] }, streak: bumpStreak(s) }));
    },
    recordTone(tone, score) {
      setState((s) => {
        const list = [...(s.toneScores?.[tone] || []), score].slice(-8);
        return {
          ...s,
          toneScores: { ...s.toneScores, [tone]: list },
          activityLog: addActivity(s.activityLog, "tones"),
          daily: { ...ensureDaily(s), tones: true },
          streak: bumpStreak(s),
        };
      });
    },
    markStoryRead(id) {
      setState((s) => {
        if ((s.readStories || []).includes(id)) return s;
        return { ...s, readStories: [...(s.readStories || []), id], activityLog: addActivity(s.activityLog, "reads"), streak: bumpStreak(s) };
      });
      logEvent(id, true, "reading", null, { type: "read", skill: "reading" });
    },
    recordWriting({ char, mistakes, stars, ms }) {
      setState((s) => {
        const prev = s.writingStats?.[char] || { attempts: 0, mistakes: 0, bestStars: 0 };
        return {
          ...s,
          writingStats: {
            ...(s.writingStats || {}),
            [char]: { attempts: prev.attempts + 1, mistakes: prev.mistakes + mistakes, bestStars: Math.max(prev.bestStars, stars) },
          },
          stats: bumpStats(s.stats, isPass(stars)),
          skills: bumpSkill(s.skills, "writing", isPass(stars)),
          activityLog: addActivity(s.activityLog, "writes"),
          streak: bumpStreak(s),
        };
      });
      logEvent(`write:${char}`, isPass(stars), "lesson", ms, { type: "write", skill: "writing" });
    },
    recordGrammar({ topicId, correct, ms, type }) {
      setState((s) => {
        const prev = s.grammarStats?.[topicId] || { answers: 0, correct: 0 };
        return {
          ...s,
          grammarStats: { ...(s.grammarStats || {}), [topicId]: { answers: prev.answers + 1, correct: prev.correct + (correct ? 1 : 0) } },
          stats: bumpStats(s.stats, correct),
          skills: bumpSkill(s.skills, "grammar", correct),
          activityLog: addActivity(s.activityLog, "grammar"),
          streak: bumpStreak(s),
        };
      });
      logEvent(`grammar:${topicId}`, correct, "lesson", ms, { type: type || "grammar", skill: "grammar" });
    },
    setStandard(value) {
      if (value !== "2.0") return;
      setState((s) => ({ ...s, hskStandard: value }));
    },
    setResearchConsent(value) {
      const u = userRef.current;
      const at = new Date().toISOString();
      setState((s) => ({ ...s, researchConsent: value, researchConsentAt: at }));
      if (!value && u?.id) clearQueue(u.id);
      if (supabase && u?.id && !u.guest) {
        profileApi
          .updateProfile(u.id, { research_consent: value, research_consent_at: at })
          .catch((e) => console.warn("profiles consent:", e));
      }
    },
    async deleteResearchData() {
      const u = userRef.current;
      if (u?.id) clearQueue(u.id);
      await profileApi.deleteResearchData();
    },
    setSeal(hanzi) {
      if (typeof hanzi !== "string" || !hanzi) return;
      setState((s) => ({ ...s, sealHanzi: hanzi }));
    },
    markPlacementDone() {
      setState((s) => (s.placementDone ? s : { ...s, placementDone: true, startedAt: s.startedAt || new Date().toISOString() }));
    },
    setPlan(plan) {
      setState((s) => ({ ...s, plan: { ...s.plan, ...plan } }));
    },
    setTarget(level) {
      setState((s) => ({ ...s, targetHsk: Math.min(Math.max(level, 1), 6) }));
    },
    logRecommendations(items, action) {
      const u = userRef.current;
      if (!supabase || !u?.id || u.guest || syncBlocked.current || stateRef.current.researchConsent !== true) return;
      enqueueRecommendations(u.id, items.map((r) => ({ ...r, action })));
      flushQueue(u.id).catch((e) => console.warn("event queue:", e));
    },
    addStudySeconds(sec) {
      setState((s) => {
        const key = todayKey();
        const log = { ...(s.studyLog || {}) };
        log[key] = (log[key] || 0) + sec;
        return { ...s, studyLog: log };
      });
    },
    toggleTheme() {
      setState((s) => ({ ...s, theme: s.theme === "dark" ? "light" : "dark" }));
    },
  }), [state, hydrate, resetLocalState]);

  const finishRecovery = useCallback(() => {
    setRecovery(false);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const value = useMemo(() => ({ ...api, authReady, syncStatus, recovery, finishRecovery }), [api, authReady, syncStatus, recovery, finishRecovery]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppState() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAppState outside provider");
  return ctx;
}