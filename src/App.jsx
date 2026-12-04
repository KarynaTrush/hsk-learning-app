import React, { Suspense, lazy, useEffect, useState } from 'react';
import { useTranslation } from "react-i18next";
import Sidebar from "./components/layout/Sidebar";
import Header from "./components/layout/Header";
import Footer from "./components/layout/Footer";
import Tour from "./components/tour/Tour";
import SpeechNotice from "./components/ui/SpeechNotice";
import ConsentDialog from "./components/ui/ConsentDialog";
import TopBar from "./components/layout/TopBar";
import AuthScreen from "./pages/Auth/AuthScreen";
import ResetPasswordScreen from "./pages/Auth/ResetPasswordScreen";
import DashboardScreen from "./pages/Dashboard/DashboardScreen";
import BackBar from "./components/ui/BackBar";
import { useAppState } from "./state/AppState";
import { nodeById, nodeTitle } from "./data/path";
import { frontierNodeId } from "./lib/progress";
import ContentGate from "./state/ContentGate";
import PageLoader from "./components/ui/PageLoader";
import { hideSplash } from "./lib/splash";

const PlacementTestScreen = lazy(() => import("./pages/PlacementTest/PlacementTestScreen"));
const LearningPathScreen = lazy(() => import("./pages/LearningPath/LearningPathScreen"));
const LessonScreen = lazy(() => import("./pages/Lesson/LessonScreen"));
const ProfileScreen = lazy(() => import("./pages/Profile/ProfileScreen"));
const ToneVisualizerScreen = lazy(() => import("./pages/ToneVisualizer/ToneVisualizerScreen"));
const CharacterDetailScreen = lazy(() => import("./pages/CharacterDetail/CharacterDetailScreen"));
const MistakesScreen = lazy(() => import("./pages/Mistakes/MistakesScreen"));
const ReviewsScreen = lazy(() => import("./pages/Reviews/ReviewsScreen"));
const ReadingScreen = lazy(() => import("./pages/Reading/ReadingScreen"));
const AccountScreen = lazy(() => import("./pages/Account/AccountScreen"));
const GrammarScreen = lazy(() => import("./pages/Grammar/GrammarScreen"));
const WritingScreen = lazy(() => import("./pages/Writing/WritingScreen"));
const GoalsScreen = lazy(() => import("./pages/Goals/GoalsScreen"));
const PrivacyScreen = lazy(() => import("./pages/Privacy/PrivacyScreen"));

const RESTORABLE_SCREENS = ["main", "mistakes", "reviews"];
const SKIP_PLACEMENT_IN_DEV = import.meta.env.DEV;

function AppInner() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage || "ru";
  const { state, openLesson, authReady, addStudySeconds, logRecommendations, markPlacementDone, recovery } = useAppState();

  const hasSession = Boolean(state.user || state.placementDone);
  const needsPlacement = !state.placementDone && !SKIP_PLACEMENT_IN_DEV;

  const [screen, setScreen] = useState(() => {
    if (hasSession && !needsPlacement) {
      const saved = localStorage.getItem("hsk_current_screen");
      return RESTORABLE_SCREENS.includes(saved) ? saved : "main";
    }
    if (hasSession) return "placement";
    return "auth";
  });

  const [activeTab, setActiveTab] = useState(() => localStorage.getItem("hsk_current_tab") || "dashboard");
  const [tourOpen, setTourOpen] = useState(false);

  useEffect(() => {
    if (authReady) hideSplash();
  }, [authReady]);
  const [focusHanzi, setFocusHanzi] = useState("食");
  const [focus, setFocus] = useState(null);
  const [returnTo, setReturnTo] = useState(null);

  function goMain(tab = "dashboard") {
    setFocus(null);
    setActiveTab(tab);
    setScreen("main");
    localStorage.setItem("hsk_current_screen", "main");
    localStorage.setItem("hsk_current_tab", tab);
  }

  const saveAndSetScreen = (newScreen) => {
    setScreen(newScreen);
    localStorage.setItem("hsk_current_screen", newScreen);
  };

  function openSub(name) {
    setReturnTo(screen === "main" ? { screen: "main", tab: activeTab } : { screen });
    setFocus(null);
    saveAndSetScreen(name);
  }

  const DEFAULT_BACK = { mistakes: "profile", reviews: "profile", grammar: "profile", goals: "profile", account: "dashboard", character: "dashboard" };

  function goBack() {
    const target = returnTo || { screen: "main", tab: DEFAULT_BACK[screen] || "dashboard" };
    setReturnTo(null);
    if (target.screen === "main") goMain(target.tab);
    else saveAndSetScreen(target.screen);
  }

  function handleMenuSelect(item) {
    if (item === "errors") openSub("mistakes");
    if (item === "srs") openSub("reviews");
    if (item === "stories") goMain("stories");
    if (item === "goals") openSub("goals");
    if (item === "grammar") openSub("grammar");
  }

  function openRecommendation(rec) {
    logRecommendations([rec], "click");
    openTarget(rec);
  }

  function openTarget(rec) {
    const tg = rec.target || {};
    if (rec.type === "lesson") startLesson(tg.nodeId);
    else if (rec.type === "review") openSub("reviews");
    else if (rec.type === "mistakes") openSub("mistakes");
    else if (rec.type === "tones") {
      goMain("tones");
      setFocus({ tone: tg.tone });
    } else if (rec.type === "writing") {
      goMain("writing");
      setFocus({ char: tg.char });
    } else if (rec.type === "grammar") {
      openSub("grammar");
      setFocus({ topicId: tg.topicId });
    } else if (rec.type === "read") {
      goMain("stories");
      setFocus({ storyId: tg.storyId });
    }
  }

  function startLesson(nodeId, hanzis) {
    openLesson(nodeId, hanzis);
    saveAndSetScreen("lesson");
  }

  function finishPlacement() {
    markPlacementDone();
    goMain("dashboard");
  }

  useEffect(() => {
    if (!authReady) return;
    if (!state.user && screen !== "auth") setScreen("auth");
    if (state.user && screen === "auth") setScreen(needsPlacement ? "placement" : "main");
    if (state.user && screen === "placement" && state.placementDone) goMain("dashboard");
  }, [authReady, state.user, screen, needsPlacement, state.placementDone]);

  useEffect(() => {
    const tracked = ["lesson", "reviews", "mistakes", "grammar"].includes(screen) || (screen === "main" && ["tones", "writing", "stories"].includes(activeTab));
    if (!tracked || !state.user) return undefined;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") addStudySeconds(30);
    }, 30000);
    return () => clearInterval(id);
  }, [screen, activeTab, state.user]);

  const node = nodeById(state.activeNodeId);

  useEffect(() => {
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500));
    const handle = idle(() => {
      import("./pages/LearningPath/LearningPathScreen");
      import("./pages/Lesson/LessonScreen");
      import("./pages/Profile/ProfileScreen");
    });
    return () => {
      if (window.cancelIdleCallback && typeof handle === "number") window.cancelIdleCallback(handle);
    };
  }, []);

  const subScreenLabel = {
    lesson: {
      title: node ? nodeTitle(node, lang) : t("screens.lessonTitle"),
      subtitle: node ? `${node.hanzi} · HSK ${node.level}` : t("screens.lessonSubtitle"),
    },
    character: { title: t("screens.characterTitle"), subtitle: `字卡 · ${focusHanzi}` },
    mistakes: { title: t("screens.mistakesTitle"), subtitle: t("screens.mistakesSubtitle") },
    reviews: { title: t("screens.reviewsTitle"), subtitle: t("screens.reviewsSubtitle") },
    account: { title: t("account.title"), subtitle: t("account.subtitle") },
    grammar: { title: t("grammar.title"), subtitle: t("grammar.kicker") },
    goals: { title: t("goals.title"), subtitle: t("goals.subtitle") },
    privacy: { title: t("privacy.title"), subtitle: t("privacy.subtitle") },
    retest: { title: t("pt.retake.title"), subtitle: t("pt.retake.subtitle") },
  };

  if (!authReady) {
    return (
      <div className="min-h-dvh flex items-center justify-center" style={{ backgroundColor: "var(--background)", color: "var(--muted-foreground)" }}>
        {t("auth.loading")}
      </div>
    );
  }

  if (recovery) return <ResetPasswordScreen />;

  const isAuth = screen === "auth" || screen === "placement";
  const isMain = screen === "main";
  const isSub = !isAuth && !isMain;

  if (isAuth) {
    return (
      <div className="min-h-dvh bg-background flex flex-col">
        {screen === "auth" && (
          <div className="flex-1 flex">
            <AuthScreen onAuth={() => saveAndSetScreen(needsPlacement ? "placement" : "main")} />
          </div>
        )}
        {screen === "placement" && (
          <>
            <TopBar title={t("placement.bar")} onSkip={finishPlacement} />
            <div className="flex-1 flex">
              <Suspense fallback={<PageLoader />}>
                <PlacementTestScreen onComplete={finishPlacement} />
              </Suspense>
            </div>
          </>
        )}
      </div>
    );
  }

  const subMeta = subScreenLabel[screen];
  const tabTitles = {
    dashboard: { title: t("nav.dashboard"), subtitle: t("nav.dashboardSub") },
    path: { title: t("nav.path"), subtitle: t("nav.pathSub") },
    tones: { title: t("nav.tones"), subtitle: t("nav.tonesSub") },
    writing: { title: t("nav.writing"), subtitle: t("nav.writingSub") },
    stories: { title: t("nav.stories"), subtitle: t("nav.storiesSub") },
    profile: { title: t("nav.profile"), subtitle: t("nav.profileSub") },
  };

  const currentHeaderMeta = isSub ? subMeta : tabTitles[activeTab];
  const backName =
    (returnTo?.screen === "main"
      ? tabTitles[returnTo.tab]?.title
      : returnTo
        ? subScreenLabel[returnTo.screen]?.title
        : tabTitles[DEFAULT_BACK[screen] || "dashboard"]?.title) || "";

  const footer = <Footer onNavigateTab={goMain} onOpenSub={openSub} />;

  return (
    <div className="min-h-dvh flex flex-col w-full overflow-x-clip" style={{ backgroundColor: "var(--background)" }}>
      <div className="flex-1 flex w-full items-stretch">
        <Tour open={tourOpen} onClose={() => setTourOpen(false)} />
        <SpeechNotice />
        <ConsentDialog hidden={screen === "privacy"} onOpenPrivacy={() => openSub("privacy")} />
        <Sidebar isMain={isMain} activeTab={activeTab} goMain={goMain} />
        <div className="flex-1 flex flex-col min-w-0 w-full">
          <Header
            title={currentHeaderMeta?.title}
            subtitle={currentHeaderMeta?.subtitle}
            onProfileClick={() => openSub("account")}
            onHelpClick={() => setTourOpen(true)}
            onOpenCharacter={(hanzi) => { setFocusHanzi(hanzi); openSub("character"); }}
          />
          <main className="flex-1 flex flex-col overflow-x-hidden pb-[calc(var(--bottom-nav-height)+1rem)] md:pb-6">
            {isSub && screen !== "lesson" && (
              <BackBar label={t("back.to", { name: backName })} onClick={goBack} />
            )}
            <Suspense fallback={<PageLoader />}>
            {screen === "main" && activeTab === "dashboard" && (
              <DashboardScreen
                onOpenRecommendation={openRecommendation}
                onStartLesson={() => startLesson(frontierNodeId(state.completedNodeIds))}
                onStartReview={() => openSub("reviews")}
                onOpenTones={() => goMain("tones")}
                onOpenWriting={() => goMain("writing")}
              />
            )}
            {screen === "main" && activeTab === "path" && (
              <LearningPathScreen onNodeSelect={(id) => startLesson(id)} />
            )}
            {screen === "main" && activeTab === "tones" && (
              <ToneVisualizerScreen key={`t${focus?.tone || 0}`} initialTone={focus?.tone} />
            )}
            {screen === "main" && activeTab === "writing" && (
              <WritingScreen key={`w${focus?.char || ""}`} initialChar={focus?.char} />
            )}
            {screen === "main" && activeTab === "stories" && (
              <ReadingScreen key={`r${focus?.storyId || ""}`} initialStoryId={focus?.storyId} />
            )}
            {screen === "main" && activeTab === "profile" && (
              <ProfileScreen onMenuSelect={handleMenuSelect} />
            )}
            {screen === "lesson" && (
              <LessonScreen onComplete={() => goMain("path")} />
            )}
            {screen === "character" && (
              <CharacterDetailScreen
                hanzi={focusHanzi}
                onPractice={(hanzis) => startLesson(state.activeNodeId, hanzis)}
                onOpenTarget={openTarget}
                onOpenWord={setFocusHanzi}
                onStartLesson={startLesson}
              />
            )}
            {screen === "mistakes" && (
              <MistakesScreen
                onOpenTarget={openTarget}
                onBack={goBack}
                onPractice={(hanzis) => startLesson(state.activeNodeId, hanzis)}
              />
            )}
            {screen === "account" && <AccountScreen footer={footer} onRetest={() => openSub("retest")} onOpenPrivacy={() => openSub("privacy")} />}
            {screen === "privacy" && <PrivacyScreen />}
            {screen === "retest" && <PlacementTestScreen mode="retake" onComplete={goBack} />}
            {screen === "grammar" && (
              <GrammarScreen key={`g${focus?.topicId || 0}`} initialTopicId={focus?.topicId} />
            )}
            {screen === "goals" && <GoalsScreen />}
            {screen === "reviews" && <ReviewsScreen onBack={goBack} />}
            </Suspense>
          </main>
        </div>
      </div>
      {screen !== "lesson" && <div className="hidden md:block">{footer}</div>}
    </div> 
  );
}

export default function App() {
  return (
    <ContentGate>
      <AppInner />
    </ContentGate>
  );
}