import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { initPwa, installMode, promptInstall, subscribeInstall } from "../src/lib/pwa.js";

const ORIGIN = "https://app.test";
const normalize = (request) => new URL(typeof request === "string" ? request : request.url, ORIGIN).href;

function makeCaches() {
  const stores = new Map();
  const open = async (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    return {
      async match(request) {
        const hit = store.get(normalize(request));
        return hit ? hit.clone() : undefined;
      },
      async put(request, response) {
        store.set(normalize(request), response.clone());
      },
      async addAll(urls) {
        for (const url of urls) store.set(normalize(url), new Response(`cached:${url}`));
      },
      async keys() {
        return [...store.keys()].map((url) => ({ url }));
      },
      async delete(request) {
        return store.delete(normalize(request));
      },
    };
  };
  return {
    stores,
    open,
    async match(request) {
      for (const name of stores.keys()) {
        const hit = await (await open(name)).match(request);
        if (hit) return hit;
      }
      return undefined;
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name) {
      return stores.delete(name);
    },
  };
}

function loadWorker() {
  const handlers = {};
  const caches = makeCaches();
  const state = { fetch: async () => new Response("network"), windows: [], opened: [], notifications: [] };
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type, fn) => {
      handlers[type] = fn;
    },
    skipWaiting: () => {},
    registration: {
      showNotification: async (title, options) => {
        state.notifications.push({ title, options });
      },
    },
    clients: {
      claim: async () => {},
      matchAll: async () => state.windows,
      openWindow: async (url) => {
        state.opened.push(url);
      },
    },
  };
  vm.runInNewContext(readFileSync("public/sw.js", "utf8"), { self, caches, fetch: (request) => state.fetch(request), Response, URL, Promise, console });
  async function dispatch(type, request) {
    const extra = type === "push" || type === "notificationclick" ? request || {} : {};
    const event = { request, ...extra, responded: false, waited: null, respondWith(promise) { this.responded = true; this.promise = promise; }, waitUntil(promise) { this.waited = promise; } };
    handlers[type](event);
    if (event.waited) await event.waited;
    return { event, response: event.responded ? await event.promise : null };
  }
  return { caches, state, dispatch };
}

const page = (url, mode = "navigate") => ({ method: "GET", url: `${ORIGIN}${url}`, mode });

test("installation caches the app shell", async () => {
  const sw = loadWorker();
  await sw.dispatch("install");
  const cached = await sw.caches.match("/index.html");
  assert.ok(cached);
});

test("the page opens online with the fresh version and the copy is updated", async () => {
  const sw = loadWorker();
  sw.state.fetch = async () => new Response("fresh page");
  const { response } = await sw.dispatch("fetch", page("/"));
  assert.equal(await response.text(), "fresh page");
  assert.equal(await (await sw.caches.match("/index.html")).text(), "fresh page");
});

test("offline, the saved copy of the page is opened", async () => {
  const sw = loadWorker();
  await sw.dispatch("install");
  sw.state.fetch = async () => {
    throw new TypeError("offline");
  };
  const { response } = await sw.dispatch("fetch", page("/lessons"));
  assert.equal(await response.text(), "cached:/index.html");
});

test("offline with no saved copy, a clear response is returned", async () => {
  const sw = loadWorker();
  sw.state.fetch = async () => {
    throw new TypeError("offline");
  };
  const { response } = await sw.dispatch("fetch", page("/"));
  assert.equal(response.status, 503);
});

test("build files are served from the cache after the first load", async () => {
  const sw = loadWorker();
  sw.state.fetch = async () => new Response("bundle code");
  const first = await sw.dispatch("fetch", page("/assets/app-abc123.js", "no-cors"));
  assert.equal(await first.response.text(), "bundle code");
  sw.state.fetch = async () => {
    throw new TypeError("offline");
  };
  const second = await sw.dispatch("fetch", page("/assets/app-abc123.js", "no-cors"));
  assert.equal(await second.response.text(), "bundle code");
});

test("character strokes are saved so writing works offline", async () => {
  const sw = loadWorker();
  const request = { method: "GET", url: "https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0/%E5%A5%BD.json", mode: "cors" };
  sw.state.fetch = async () => new Response('{"strokes":[]}');
  await sw.dispatch("fetch", request);
  sw.state.fetch = async () => {
    throw new TypeError("offline");
  };
  const { response } = await sw.dispatch("fetch", request);
  assert.equal(await response.text(), '{"strokes":[]}');
});

test("requests to Supabase and all non-GET requests are not intercepted", async () => {
  const sw = loadWorker();
  const supabase = await sw.dispatch("fetch", { method: "GET", url: "https://xmfbytrnbuojjlpsvvwt.supabase.co/rest/v1/lessons", mode: "cors" });
  const post = await sw.dispatch("fetch", { method: "POST", url: `${ORIGIN}/assets/app.js`, mode: "cors" });
  assert.equal(supabase.event.responded, false);
  assert.equal(post.event.responded, false);
});

test("activation removes the caches of previous versions", async () => {
  const sw = loadWorker();
  await sw.caches.open("legacy-cache");
  await sw.dispatch("install");
  await sw.dispatch("activate");
  const names = await sw.caches.keys();
  assert.ok(!names.includes("legacy-cache"));
  assert.ok(names.some((name) => name.startsWith("xinna-sw-v2")));
});

test("an incoming message is shown as a notification with an icon and a link", async () => {
  const sw = loadWorker();
  await sw.dispatch("push", { data: { json: () => ({ title: "Time to review your words", body: "Due: 5", url: "/" }) } });
  assert.equal(sw.state.notifications.length, 1);
  assert.equal(sw.state.notifications[0].title, "Time to review your words");
  assert.equal(sw.state.notifications[0].options.body, "Due: 5");
  assert.equal(sw.state.notifications[0].options.icon, "/icons/icon-192.png");
});

test("if a message arrives without data, an XINNA notification is still shown", async () => {
  const sw = loadWorker();
  await sw.dispatch("push", {});
  assert.equal(sw.state.notifications[0].title, "XINNA");
});

test("on notification click an open window gets focus, and if there is none, a new one is opened", async () => {
  const sw = loadWorker();
  let focused = false;
  sw.state.windows = [{ focus: async () => { focused = true; } }];
  let closed = false;
  await sw.dispatch("notificationclick", { notification: { close: () => { closed = true; }, data: { url: "/" } } });
  assert.equal(closed, true);
  assert.equal(focused, true);
  sw.state.windows = [];
  await sw.dispatch("notificationclick", { notification: { close() {}, data: { url: "/reviews" } } });
  assert.deepEqual(sw.state.opened, ["/reviews"]);
});

function fakeBrowser({ standalone = false, agent = "Mozilla/5.0 (Linux; Android 14)" } = {}) {
  const handlers = {};
  globalThis.window = {
    addEventListener: (type, fn) => {
      handlers[type] = fn;
    },
    matchMedia: () => ({ matches: standalone }),
  };
  Object.defineProperty(globalThis, "navigator", { value: { userAgent: agent }, configurable: true });
  return handlers;
}

test("install button: appears after the browser event and disappears after installation", async () => {
  const handlers = fakeBrowser();
  initPwa();
  assert.equal(installMode(), "none");
  let calls = 0;
  const unsubscribe = subscribeInstall(() => {
    calls += 1;
  });
  let prompted = false;
  handlers.beforeinstallprompt({ preventDefault() {}, prompt() { prompted = true; }, userChoice: Promise.resolve({ outcome: "accepted" }) });
  assert.equal(installMode(), "prompt");
  assert.equal(await promptInstall(), "accepted");
  assert.equal(prompted, true);
  assert.equal(installMode(), "none");
  assert.equal(await promptInstall(), "unavailable");
  assert.ok(calls >= 2);
  unsubscribe();
});

test("on iPhone a hint is shown, and in the installed app a marker", () => {
  fakeBrowser({ agent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)" });
  assert.equal(installMode(), "ios");
  fakeBrowser({ standalone: true });
  assert.equal(installMode(), "installed");
});