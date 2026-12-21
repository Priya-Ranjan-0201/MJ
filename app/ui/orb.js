/* Standalone always-on-top compact MJ Orb expanding to a glass command bar (6 states). */
(function () {
  "use strict";
  const { el, Orb, Button } = window.MJUI;
  const host = document.getElementById("orbRoot");
  const STATES = ["idle", "listening", "thinking", "acting", "confirming", "error"];
  let orbState = "idle";
  let expanded = false;

  const orb = Orb({
    id: "floatingOrb",
    size: "sm",
    state: orbState,
    ariaLabel: "Toggle MJ command bar",
    onClick: () => {
      expanded = !expanded;
      render();
    },
  });

  const input = el("input", {
    id: "orbInput",
    placeholder: "Ask MJ…",
    "aria-label": "Quick command",
    onKeydown: (e) => {
      if (e.key === "Enter" && input.value.trim()) {
        window.pilot?.send?.("send", input.value.trim());
        input.value = "";
        setState("acting");
      } else if (e.key === "Escape") {
        expanded = false;
        render();
      }
    },
  });

  const shell = el("div", { id: "orbShell", class: "orb-shell", "data-state": orbState }, [orb]);

  function setState(next) {
    orbState = STATES.includes(next) ? next : "idle";
    orb.setState(orbState);
    shell.dataset.state = orbState;
  }

  function render() {
    shell.classList.toggle("is-expanded", expanded);
    if (expanded) {
      shell.replaceChildren(
        orb,
        input,
        Button({ variant: "ghost", iconName: "stop", ariaLabel: "Stop", onClick: () => { window.pilot?.send?.("stop"); setState("idle"); } }),
      );
      input.focus();
    } else {
      shell.replaceChildren(orb);
    }
  }

  host.append(shell);
  window.__mjOrb = { setState, setExpanded: (on) => { expanded = !!on; render(); }, STATES };
})();
