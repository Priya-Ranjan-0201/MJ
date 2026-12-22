/* Standalone always-on-top compact MJ Orb with Canvas 2D particle HUD (9 states). */
(function () {
  "use strict";
  const { el, Button } = window.MJUI;
  const { createParticleOrb, ORB_STATES } = window.MJOrbHUD;
  const host = document.getElementById("orbRoot");
  const STATES = Array.isArray(ORB_STATES)
    ? ORB_STATES
    : ["idle", "wake", "listening", "thinking", "tool", "speaking", "confirming", "done", "error"];

  let orbState = "idle";
  let expanded = false;
  let orbTheme = (() => {
    try {
      const saved = window.localStorage?.getItem("mj.theme");
      return saved === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  })();

  if (document.documentElement) {
    document.documentElement.dataset.theme = orbTheme;
  }

  const canvas = el("canvas", {
    id: "floatingOrbCanvas",
    width: "52",
    height: "52",
    "aria-hidden": "true",
    style: "display:block;width:52px;height:52px;pointer-events:none;",
  });

  const orbBtn = el(
    "button",
    {
      id: "floatingOrb",
      type: "button",
      class: "mj-orb mj-orb-sm",
      "data-state": orbState,
      "aria-label": "Toggle MJ command bar",
      onClick: () => {
        expanded = !expanded;
        render();
      },
    },
    [canvas],
  );

  const hud = createParticleOrb(canvas, {
    size: 52,
    state: orbState,
    theme: orbTheme,
    particleCount: 28,
  });

  const input = el("input", {
    id: "orbInput",
    placeholder: "Ask MJ…",
    "aria-label": "Quick command",
    onKeydown: (e) => {
      if (e.key === "Enter" && input.value.trim()) {
        window.pilot?.send?.("send", input.value.trim());
        input.value = "";
        setState("tool");
      } else if (e.key === "Escape") {
        expanded = false;
        render();
      }
    },
  });

  const shell = el("div", { id: "orbShell", class: "orb-shell", "data-state": orbState }, [orbBtn]);

  function normalizeOrbState(next) {
    if (next === "acting") return "tool";
    return STATES.includes(next) ? next : "idle";
  }

  function setState(next) {
    orbState = normalizeOrbState(next);
    hud.setState(orbState);
    orbBtn.dataset.state = orbState;
    shell.dataset.state = orbState;
    return orbState;
  }

  function getState() {
    return orbState;
  }

  function setTheme(next) {
    orbTheme = next === "light" ? "light" : "dark";
    if (document.documentElement) {
      document.documentElement.dataset.theme = orbTheme;
    }
    hud.setTheme?.(orbTheme);
    return orbTheme;
  }

  function getTheme() {
    return orbTheme;
  }

  function setLevel(level) {
    return hud.setLevel(level);
  }

  function setTtsLevel(level) {
    return hud.setTtsLevel(level);
  }

  function setComplexity(complexity) {
    return hud.setComplexity(complexity);
  }

  function render() {
    shell.classList.toggle("is-expanded", expanded);
    if (expanded) {
      shell.replaceChildren(
        orbBtn,
        input,
        Button({
          variant: "ghost",
          iconName: "stop",
          ariaLabel: "Stop",
          onClick: () => {
            window.pilot?.send?.("stop");
            setState("idle");
          },
        }),
      );
      input.focus();
    } else {
      shell.replaceChildren(orbBtn);
    }
  }

  // Pause rendering immediately when hidden; resume when visible again.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) hud.pause();
    else hud.resume();
  });

  // Wire live mic-level / state updates when running under preload bridge.
  if (typeof window.pilot?.on === "function") {
    window.pilot.on("state", (payload) => {
      const next = typeof payload === "string" ? payload : payload?.state;
      if (next) setState(next);
      if (typeof payload?.level === "number") setLevel(payload.level);
      if (typeof payload?.ttsLevel === "number") setTtsLevel(payload.ttsLevel);
      if (typeof payload?.complexity === "number") setComplexity(payload.complexity);
    });
    window.pilot.on("mic-level", (payload) => {
      const level = typeof payload === "number" ? payload : payload?.level;
      if (typeof level === "number") setLevel(level);
    });
  }

  host.append(shell);
  window.__mjOrb = {
    setState,
    setTheme,
    getTheme,
    setExpanded: (on) => {
      expanded = Boolean(on);
      render();
    },
    setLevel,
    setTtsLevel,
    setComplexity,
    getState,
    STATES,
    hud,
  };
})();
