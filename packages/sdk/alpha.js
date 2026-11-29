/*!
 * Alpha SDK · verify test steps, run A/B tests, see real usage.
 * Dependency-free. Never sends keystrokes, form values or screen content.
 *
 *   <script src="https://<alpha>/sdk.js" data-key="pk_…" defer></script>
 *   alpha.step('made_flashcards', { count: 12 })        // → Promise<{ verified, credits, first }>
 *   const v = await alpha.variant('share_button', ['A', 'B'], { goal: 'shared_note' })
 *   alpha.track('opened_settings')
 *   alpha.identify('user_123')                            // optional: your own user id (hashed by Alpha)
 *   alpha.release('1.4.2')                                // after each deploy
 */
(function (window, document) {
  "use strict";
  if (window.alpha && window.alpha.__loaded) return;

  var VERSION = "1.0.0";
  var MAX_QUEUE = 50;
  var FLUSH_MS = 2000;

  var script = document.currentScript;
  var state = {
    key: null,
    endpoint: null,
    queue: [],
    timer: null,
    loadedAt: Date.now(),
    humanSignals: 0, // pointer moves, keys, touches, scrolls
    lastClick: { sel: "", t: 0, n: 0 },
  };

  // ---------- storage helpers (never throw: private mode, blocked storage) ----------
  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} }
  function ssGet(k) { try { return window.sessionStorage.getItem(k); } catch (e) { return null; } }
  function ssSet(k, v) { try { window.sessionStorage.setItem(k, v); } catch (e) {} }

  function randomId() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    return "u" + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  /** Anonymous id per browser, or the id passed to identify(). Alpha hashes it server-side. */
  function userId() {
    var known = lsGet("alpha_user");
    if (known) return known;
    var anon = lsGet("alpha_anon");
    if (!anon) { anon = randomId(); lsSet("alpha_anon", anon); }
    return anon;
  }

  /** Alpha tester sessions open the product with ?alpha_session=<id>; remember it for this tab. */
  function testerSession() {
    try {
      var fromUrl = new URLSearchParams(window.location.search).get("alpha_session");
      if (fromUrl && /^[0-9a-f-]{36}$/i.test(fromUrl)) { ssSet("alpha_session", fromUrl); lsSet("alpha_session", fromUrl); return fromUrl; }
    } catch (e) {}
    return ssGet("alpha_session") || lsGet("alpha_session");
  }

  // ---------- bot score: 0 (human) … 1 (bot) ----------
  function botScore(type) {
    var s = 0;
    if (navigator.webdriver) s += 0.6;
    if (state.humanSignals === 0 && Date.now() - state.loadedAt > 1500) s += 0.25;
    if (type === "step" && Date.now() - state.loadedAt < 300) s += 0.3; // impossible speed
    return Math.min(1, Math.round(s * 100) / 100);
  }
  ["pointermove", "keydown", "touchstart", "scroll", "wheel"].forEach(function (ev) {
    window.addEventListener(ev, function () { state.humanSignals++; }, { passive: true, capture: true });
  });

  // ---------- transport ----------
  function cleanProps(props) {
    var out = {};
    if (!props || typeof props !== "object") return out;
    var keys = Object.keys(props).slice(0, 20);
    for (var i = 0; i < keys.length; i++) {
      var v = props[keys[i]];
      if (typeof v === "number" || typeof v === "boolean") out[keys[i].slice(0, 40)] = v;
      else if (typeof v === "string") out[keys[i].slice(0, 40)] = v.slice(0, 120);
    }
    return out;
  }

  function payload(events) {
    return JSON.stringify({
      key: state.key,
      uid: userId(),
      session: testerSession() || undefined,
      sdk: VERSION,
      events: events,
    });
  }

  function enqueue(type, name, props) {
    if (!state.key) return;
    state.queue.push({
      type: type,
      name: String(name || "").slice(0, 120),
      props: cleanProps(props),
      ts: new Date().toISOString(),
      path: routeName(),
      bot: botScore(type),
    });
    if (state.queue.length >= MAX_QUEUE) flush();
    else if (!state.timer) state.timer = setTimeout(flush, FLUSH_MS);
  }

  /** Sends queued events. Uses text/plain so no CORS preflight is needed. */
  function flush(useBeacon) {
    if (state.timer) { clearTimeout(state.timer); state.timer = null; }
    if (!state.queue.length || !state.key) return Promise.resolve(null);
    var events = state.queue.splice(0, MAX_QUEUE);
    var body = payload(events);
    var url = state.endpoint + "/api/ingest";
    if (useBeacon && navigator.sendBeacon) {
      navigator.sendBeacon(url, new Blob([body], { type: "text/plain" }));
      return Promise.resolve(null);
    }
    return fetch(url, { method: "POST", body: body, headers: { "content-type": "text/plain" }, keepalive: true, credentials: "omit" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  // ---------- automatic events ----------
  /** Current route: path plus hash route (for hash-routed apps), with ids masked. No query strings. */
  function routeName() {
    var hash = (window.location.hash || "").split("?")[0];
    var route = window.location.pathname + (hash.charAt(1) === "/" ? hash : "");
    return route.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}|\b\d{3,}\b/gi, ":id").slice(0, 200);
  }
  var lastPage = { route: "", t: 0 };
  function pageView() {
    var route = routeName();
    // popstate and hashchange both fire for one hash navigation: count it once.
    if (route === lastPage.route && Date.now() - lastPage.t < 1000) return;
    lastPage = { route: route, t: Date.now() };
    enqueue("page", route);
  }

  /** Short, non-identifying description of a clicked element: tag#id.class or data-alpha. */
  function selector(el) {
    if (!el || !el.tagName) return "";
    var tagged = el.closest && el.closest("[data-alpha]");
    if (tagged) return "[data-alpha=" + tagged.getAttribute("data-alpha").slice(0, 40) + "]";
    var target = el.closest ? el.closest("a,button,[role=button],input,select,textarea,label") || el : el;
    var s = target.tagName.toLowerCase();
    if (target.id) s += "#" + target.id.slice(0, 40);
    var cls = (typeof target.className === "string" ? target.className : "").trim().split(/\s+/).filter(Boolean).slice(0, 2);
    if (cls.length) s += "." + cls.join(".");
    return s.slice(0, 120);
  }

  document.addEventListener("click", function (e) {
    var sel = selector(e.target);
    var now = Date.now();
    var lc = state.lastClick;
    if (lc.sel === sel && now - lc.t < 700) lc.n++; else lc.n = 1;
    lc.sel = sel; lc.t = now;
    enqueue("click", sel);
    if (lc.n === 3) enqueue("rage_click", sel); // three quick clicks on the same thing
  }, { capture: true, passive: true });

  window.addEventListener("error", function (e) {
    enqueue("error", (e.message || "error").slice(0, 120), { source: (e.filename || "").split("/").pop(), line: e.lineno || 0 });
  });
  window.addEventListener("unhandledrejection", function (e) {
    var r = e.reason;
    enqueue("error", String((r && r.message) || r || "unhandled rejection").slice(0, 120), { kind: "promise" });
  });

  // SPA navigation
  ["pushState", "replaceState"].forEach(function (fn) {
    var orig = history[fn];
    history[fn] = function () { var out = orig.apply(this, arguments); setTimeout(pageView, 0); return out; };
  });
  window.addEventListener("popstate", pageView);
  window.addEventListener("hashchange", pageView);
  window.addEventListener("pagehide", function () { flush(true); });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") flush(true); });

  // ---------- public API ----------
  var alpha = {
    __loaded: true,
    version: VERSION,

    init: function (opts) {
      opts = opts || {};
      if (!opts.key || !/^pk_[A-Za-z0-9_-]{4,80}$/.test(opts.key)) { console.warn("[alpha] init: missing or invalid key"); return alpha; }
      state.key = opts.key;
      state.endpoint = (opts.endpoint || defaultEndpoint()).replace(/\/$/, "");
      testerSession();
      pageView();
      return alpha;
    },

    /** Mark a step you defined in your Alpha test. Resolves with the verification result for tester sessions. */
    step: function (name, props) {
      enqueue("step", name, props);
      return flush().then(function (res) {
        var r = res && res.steps && res.steps[String(name)];
        return r || { verified: false, credits: 0, first: false };
      });
    },

    track: function (name, props) { enqueue("custom", name, props); },

    identify: function (id) {
      if (id) lsSet("alpha_user", String(id).slice(0, 120));
      return alpha;
    },

    release: function (version) {
      enqueue("release", String(version || "").slice(0, 60));
      return flush();
    },

    /**
     * Sticky A/B variant. Alpha assigns it server-side (50/50 for two variants, hash of user id + key)
     * and records one exposure per user. Falls back to the first variant if Alpha can't be reached.
     */
    variant: function (key, variants, opts) {
      variants = (variants && variants.length ? variants : ["A", "B"]).map(String);
      var cacheKey = "alpha_var:" + key;
      var cached = lsGet(cacheKey);
      if (cached && variants.indexOf(cached) >= 0) return Promise.resolve(cached);
      if (!state.key) return Promise.resolve(variants[0]);
      return fetch(state.endpoint + "/api/sdk/variant", {
        method: "POST",
        headers: { "content-type": "text/plain" },
        credentials: "omit",
        body: JSON.stringify({ key: state.key, uid: userId(), session: testerSession() || undefined, experiment: key, variants: variants, goal: opts && opts.goal }),
      })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          if (j && variants.indexOf(j.variant) >= 0) { lsSet(cacheKey, j.variant); return j.variant; }
          return variants[0];
        })
        .catch(function () { return variants[0]; });
    },

    flush: function () { return flush(); },
  };

  function defaultEndpoint() {
    try { if (script && script.src) return new URL(script.src).origin; } catch (e) {}
    return window.location.origin;
  }

  window.alpha = alpha;

  // Auto-init from <script data-key="pk_…" data-endpoint="…">
  if (script && script.getAttribute("data-key")) {
    alpha.init({ key: script.getAttribute("data-key"), endpoint: script.getAttribute("data-endpoint") || undefined });
  }
  try { window.dispatchEvent(new Event("alpha:ready")); } catch (e) {}
})(window, document);
