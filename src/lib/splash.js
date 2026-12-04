const SEEN_KEY = "xinna_splash_seen";
const FADE_MS = 600;

export function hideSplash({ now = Date.now(), doc = typeof document !== "undefined" ? document : null, win = typeof window !== "undefined" ? window : {} } = {}) {
  const element = doc ? doc.getElementById("splash") : null;
  if (!element || (element.dataset && element.dataset.hiding)) return false;
  if (element.dataset) element.dataset.hiding = "1";
  const start = Number(win.__splashStart) || now;
  const minimum = Number(win.__splashMin) || 0;
  const wait = Math.max(0, minimum - (now - start));
  setTimeout(() => {
    element.classList.add("splash-hide");
    try {
      win.sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      return;
    }
  }, wait);
  setTimeout(() => element.remove(), wait + FADE_MS);
  return true;
}