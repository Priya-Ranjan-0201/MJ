/*
 * MJ Liquid Glass Interactive Widgets (REF 1, REF 3, REF 4)
 * Plugged directly into Home and Settings inside app/ui/app.js.
 * Uses zero new hues — strictly existing MJ tokens & glass.css classes.
 */
(function () {
  "use strict";

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === "text") node.textContent = String(v);
      else if (k === "html") node.innerHTML = String(v);
      else if (k.startsWith("on") && typeof v === "function") {
        node.addEventListener(k.slice(2).toLowerCase(), v);
      } else if (v !== undefined && v !== null) {
        node.setAttribute(k, String(v));
      }
    }
    for (const c of children) {
      if (c) node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return node;
  }

  let clockTimer = null;

  // Global idle/focus/visibility + animation mode + battery saver controller
  function applyAnimMode() {
    let mode = "full";
    try { mode = localStorage.getItem("mj-animations") || "full"; } catch {}
    const saver = (() => { try { return localStorage.getItem("mj-battery-saver") !== "off"; } catch { return true; } })();
    if (saver && window.__mjOnBattery && mode === "full") mode = "reduced";
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches && mode === "full") {
      mode = "reduced";
    }
    document.documentElement.dataset.anim = mode;
  }

  function syncFocusClass() {
    const idle = document.hidden || (typeof document.hasFocus === "function" && !document.hasFocus());
    document.body?.classList.toggle("mj-unfocused", idle);
  }

  if (typeof window !== "undefined" && typeof document !== "undefined") {
    applyAnimMode();
    document.addEventListener("visibilitychange", syncFocusClass);
    window.addEventListener("focus", syncFocusClass);
    window.addEventListener("blur", syncFocusClass);
    if (navigator.getBattery) {
      navigator.getBattery().then((bat) => {
        const update = () => {
          window.__mjOnBattery = !bat.charging;
          applyAnimMode();
        };
        update();
        bat.addEventListener("chargingchange", update);
      }).catch(() => {});
    }
    window.mjSetAnimations = (mode) => {
      try { localStorage.setItem("mj-animations", mode); } catch {}
      applyAnimMode();
    };
    window.mjSetBatterySaver = (on) => {
      try { localStorage.setItem("mj-battery-saver", on ? "on" : "off"); } catch {}
      applyAnimMode();
    };
  }

  function buildClockAndNowRow(ctx) {
    const { state, runAction, setTab, Toast } = ctx;
    const now = new Date();
    const hhmm = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    const dateStr = now.toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
    });

    const timeEl = el("span", { class: "mj-lg-time-main", text: hhmm });
    const secEl = el("small", { class: "mj-lg-time-sec", text: "" });

    function refreshClock() {
      if (!document.body.contains(timeEl)) {
        if (clockTimer) { clearTimeout(clockTimer); clockTimer = null; }
        return;
      }
      if (!document.hidden) {
        const d = new Date();
        timeEl.textContent = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
      }
      // Minute-aligned tick avoids per-second repaints over frosted glass cards.
      const msToNextMinute = 60_000 - (Date.now() % 60_000) + 50;
      clockTimer = setTimeout(refreshClock, msToNextMinute);
    }

    if (clockTimer) clearTimeout(clockTimer);
    clockTimer = setTimeout(refreshClock, 60_000 - (Date.now() % 60_000) + 50);

    const lastEntry = state.history?.[0] || { text: "Ready for your command", time: "Just now" };
    const isListening = state.orbState === "listening";

    // REF 3 Clock + Status Card
    const clockCard = el("section", { class: "mj-glass mj-lg-card", "aria-label": "Clock and status" }, [
      el("div", { class: "mj-lg-card-head" }, [
        el("span", { text: "Clock · Local" }),
        el("span", { class: "mj-lg-pill-mini", text: state.privacyMode === "local-only" ? "Local-only" : "Guarded" }),
      ]),
      el("div", { class: "mj-lg-clock-row" }, [
        el("div", { class: "mj-lg-time" }, [timeEl, secEl]),
        el("div", { class: "mj-lg-status-right" }, [
          el("strong", { text: state.health?.stt?.found ? "OK" : "Ready" }),
          el("small", { text: isListening ? "Listening" : "Standby" }),
        ]),
      ]),
      el("div", { class: "mj-lg-date", text: dateStr }),
    ]);

    // REF 1 Now Doing / Last Action Card
    const nowCard = el("section", { class: "mj-glass-hero mj-lg-card", "aria-label": "Now doing" }, [
      el("div", { class: "mj-lg-media-top" }, [
        el("img", {
          src: "../../branding/mj-glass-dark.svg",
          alt: "MJ",
          class: "mj-lg-album",
          onerror: function () { this.style.display = "none"; },
        }),
        el("div", { class: "mj-lg-media-copy" }, [
          el("strong", { text: lastEntry.text.slice(0, 46) }),
          el("small", { text: isListening ? "Listening locally · voice armed" : `Last action · ${lastEntry.time}` }),
        ]),
        el("div", { class: "mj-lg-eq", "aria-hidden": "true" }, [
          el("span"), el("span"), el("span"), el("span"),
        ]),
      ]),
      el("div", { class: "mj-lg-progress" }, [
        el("span", { style: `width:${isListening ? "82%" : "58%"}` }),
      ]),
      el("div", { class: "mj-lg-transport" }, [
        el("button", {
          type: "button",
          class: "mj-lg-tbtn",
          onClick: () => { runAction("undo"); Toast("Undo requested"); },
          text: "Undo",
        }),
        el("button", {
          type: "button",
          class: "mj-lg-tbtn is-accent",
          onClick: () => runAction(isListening ? "stop" : "voice"),
          text: isListening ? "Stop" : "Listen",
        }),
        el("button", {
          type: "button",
          class: "mj-lg-tbtn",
          onClick: () => setTab("history"),
          text: "History",
        }),
      ]),
    ]);

    return el("div", { class: "mj-lg-home-row" }, [clockCard, nowCard]);
  }

  function buildVSlider(label, storageKey, defaultVal) {
    let val = Number(localStorage.getItem(storageKey));
    if (!Number.isFinite(val)) val = defaultVal;
    val = Math.max(0, Math.min(100, val));

    const fill = el("div", { class: "mj-lg-vs-fill", style: `height:${val}%` });
    const pct = el("span", { class: "mj-lg-vs-pct", text: `${val}%` });
    const bot = el("span", { class: "mj-lg-vs-bot", text: label });

    const track = el("div", {
      class: "mj-lg-vs",
      role: "slider",
      tabindex: "0",
      "aria-label": label,
      "aria-valuemin": "0",
      "aria-valuemax": "100",
      "aria-valuenow": String(val),
    }, [fill, pct, bot]);

    function setValue(next) {
      val = Math.max(0, Math.min(100, Math.round(next)));
      localStorage.setItem(storageKey, String(val));
      fill.style.height = `${val}%`;
      pct.textContent = `${val}%`;
      track.setAttribute("aria-valuenow", String(val));
    }

    function fromPointer(ev) {
      const rect = track.getBoundingClientRect();
      const ratio = 1 - (ev.clientY - rect.top) / rect.height;
      setValue(ratio * 100);
    }

    track.addEventListener("pointerdown", (ev) => {
      fromPointer(ev);
      const move = (e) => fromPointer(e);
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    });

    track.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowUp") { ev.preventDefault(); setValue(val + 5); }
      if (ev.key === "ArrowDown") { ev.preventDefault(); setValue(val - 5); }
    });

    return track;
  }

  function buildControlCenter(ctx) {
    const { state, applyGlassMode, applyTheme, runAction, refreshHealth, render } = ctx;
    const isGlassFull = state.glassMode === "full";
    const isWake = state.voiceMode === "wake";
    const isHC = state.theme === "high-contrast";

    return el("section", { class: "mj-glass mj-lg-cc", "aria-label": "Control Center" }, [
      el("div", { class: "mj-lg-cc-top" }, [
        el("div", { class: "mj-lg-cc-wide" }, [
          el("div", { class: "mj-lg-cc-badge", text: "M" }),
          el("div", {}, [
            el("strong", { text: "Local-only" }),
            el("small", { text: "127.0.0.1 · Ollama" }),
          ]),
        ]),
        el("div", { class: "mj-lg-cc-wide" }, [
          el("div", {}, [
            el("strong", { text: state.health?.stt?.model || "Whisper small" }),
            el("small", { text: state.health?.stt?.found ? "Local STT ready" : "Standby" }),
          ]),
        ]),
      ]),
      el("div", { class: "mj-lg-cc-mid" }, [
        buildVSlider("Mic", "mj.cc.micLevel", 82),
        buildVSlider("Vol", "mj.cc.speechVol", 64),
        el("button", {
          type: "button",
          class: `mj-glass-tile ${isWake ? "is-on" : ""}`,
          onClick: () => {
            state.voiceMode = isWake ? "ptt" : "wake";
            render();
          },
        }, [el("strong", { text: "Wake" }), el("small", { text: isWake ? "On" : "PTT" })]),
        el("button", {
          type: "button",
          class: `mj-glass-tile ${isGlassFull ? "is-on" : ""}`,
          onClick: () => { applyGlassMode(isGlassFull ? "off" : "full"); render(); },
        }, [el("strong", { text: "Glass" }), el("small", { text: state.glassMode })]),
        el("button", {
          type: "button",
          class: `mj-glass-tile ${isHC ? "is-on" : ""}`,
          onClick: () => { applyTheme(isHC ? "dark" : "high-contrast"); render(); },
        }, [el("strong", { text: "Contrast" }), el("small", { text: isHC ? "High" : "Std" })]),
        el("button", {
          type: "button",
          class: "mj-glass-tile",
          onClick: () => refreshHealth(),
        }, [el("strong", { text: "Health" }), el("small", { text: "Check" })]),
      ]),
      el("div", { class: "mj-lg-cc-bottom" }, [
        el("button", { type: "button", class: "mj-glass-tile", onClick: () => runAction("voice") }, [el("strong", { text: "Listen" })]),
        el("button", { type: "button", class: "mj-glass-tile", onClick: () => runAction("stop") }, [el("strong", { text: "Stop" })]),
        el("button", {
          type: "button",
          class: `mj-glass-tile ${(document.documentElement.dataset.anim || "full") !== "full" ? "is-on" : ""}`,
          title: "Cycle Animations: Full / Reduced / Off",
          onClick: () => {
            const cur = (() => { try { return localStorage.getItem("mj-animations") || "full"; } catch { return "full"; } })();
            const next = cur === "full" ? "reduced" : cur === "reduced" ? "off" : "full";
            window.mjSetAnimations?.(next);
            render();
          },
        }, [el("strong", { text: "Motion" }), el("small", { text: (() => { try { return (localStorage.getItem("mj-animations") || "full"); } catch { return "full"; } })() })]),
        el("button", {
          type: "button",
          class: `mj-glass-tile ${(() => { try { return localStorage.getItem("mj-battery-saver") !== "off"; } catch { return true; } })() ? "is-on" : ""}`,
          title: "Auto-reduce animations on battery power",
          onClick: () => {
            const on = (() => { try { return localStorage.getItem("mj-battery-saver") !== "off"; } catch { return true; } })();
            window.mjSetBatterySaver?.(!on);
            render();
          },
        }, [el("strong", { text: "Battery" }), el("small", { text: (() => { try { return localStorage.getItem("mj-battery-saver") !== "off" ? "Saver" : "Std"; } catch { return "Saver"; } })() })]),
      ]),
    ]);
  }

  window.MJLiquidWidgets = { buildClockAndNowRow, buildControlCenter };
})();
