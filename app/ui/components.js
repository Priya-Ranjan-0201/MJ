/* Reusable UI component factories (14 primitives, zero framework/bundler overhead). */
(function () {
  "use strict";
  const { icon } = window.MJIcons;

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") node.className = v;
      else if (k === "text") node.textContent = v;
      else if (k === "html") node.innerHTML = v;
      else if (k.startsWith("on") && typeof v === "function")
        node.addEventListener(k.slice(2).toLowerCase(), v);
      else node.setAttribute(k, v === true ? "" : String(v));
    }
    for (const c of [].concat(children)) {
      if (c == null || c === false) continue;
      node.append(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return node;
  }

  const Button = ({ label, variant = "secondary", iconName, onClick, disabled, ariaLabel, type = "button", id, title } = {}) =>
    el("button", {
      id,
      type,
      title,
      disabled,
      "aria-label": ariaLabel || label,
      class: `mj-btn mj-btn-${variant}`,
      onClick,
    }, [
      iconName ? el("span", { class: "mj-btn-ic", html: icon(iconName, 16) }) : null,
      label ? el("span", { text: label }) : null,
    ]);

  const Toggle = ({ id, checked = false, disabled = false, label, onChange } = {}) => {
    const input = el("input", {
      id,
      type: "checkbox",
      class: "mj-toggle-input",
      "aria-label": label || "Toggle",
      checked: checked || false,
      disabled,
      onChange: (e) => onChange && onChange(e.target.checked),
    });
    return el("label", { class: "mj-toggle" }, [
      input,
      el("span", { class: "mj-toggle-track", "aria-hidden": "true" }, [
        el("span", { class: "mj-toggle-thumb" }),
      ]),
    ]);
  };

  const Segmented = ({ id, options = [], value, ariaLabel, onChange, full = false } = {}) => {
    const wrap = el("div", {
      id,
      class: `mj-seg${full ? " mj-seg-full" : ""}`,
      role: "group",
      "aria-label": ariaLabel || "Options",
    });
    const buttons = options.map((opt) =>
      el("button", {
        type: "button",
        class: `mj-seg-btn${opt.value === value ? " is-active" : ""}`,
        "data-value": opt.value,
        "aria-pressed": String(opt.value === value),
        text: opt.label,
        onClick: () => {
          buttons.forEach((b) => {
            const on = b.dataset.value === opt.value;
            b.classList.toggle("is-active", on);
            b.setAttribute("aria-pressed", String(on));
          });
          if (onChange) onChange(opt.value);
        },
      }),
    );
    wrap.append(...buttons);
    return wrap;
  };

  const Card = ({ title, subtitle, iconName, badge, actions, body, className = "" } = {}) =>
    el("article", { class: `mj-card ${className}`.trim() }, [
      title || iconName || badge || actions
        ? el("div", { class: "mj-card-head" }, [
            iconName ? el("div", { class: "mj-card-ic", html: icon(iconName, 17) }) : null,
            el("div", { class: "mj-card-titles" }, [
              title ? el("h3", { text: title }) : null,
              subtitle ? el("p", { class: "mj-muted", text: subtitle }) : null,
            ]),
            badge || null,
            actions || null,
          ])
        : null,
      body ? el("div", { class: "mj-card-body" }, body) : null,
    ]);

  const SidebarItem = ({ id, label, iconName, active = false, badge, onClick } = {}) =>
    el("button", {
      type: "button",
      class: `mj-nav-item${active ? " is-active" : ""}`,
      "data-tab": id,
      "aria-current": active ? "page" : false,
      onClick,
    }, [
      el("span", { class: "mj-nav-ic", html: icon(iconName, 17) }),
      el("span", { class: "mj-nav-label", text: label }),
      badge ? Badge({ text: badge, tone: "accent" }) : null,
    ]);

  const Badge = ({ text, tone = "neutral", dot = false, id } = {}) =>
    el("span", { id, class: `mj-badge mj-badge-${tone}` }, [
      dot ? el("i", { class: "mj-dot", "aria-hidden": "true" }) : null,
      el("span", { text }),
    ]);

  const Kbd = ({ text }) => el("kbd", { class: "mj-kbd", text });

  const Skeleton = ({ lines = 3 } = {}) =>
    el("div", { class: "mj-skeleton", "aria-hidden": "true" },
      Array.from({ length: lines }, (_, i) =>
        el("div", { class: `mj-skel-line${i === lines - 1 ? " is-short" : ""}` }),
      ),
    );

  const Waveform = ({ active = false, bars = 7, id } = {}) =>
    el("div", {
      id,
      class: `mj-wave${active ? " is-active" : ""}`,
      "aria-hidden": "true",
    }, Array.from({ length: bars }, (_, i) =>
      el("span", { class: "mj-wave-bar", style: `--i:${i}` }),
    ));

  const Orb = ({ state = "idle", size = "lg", id, onClick, ariaLabel = "MJ Voice Orb" } = {}) => {
    const node = el("button", {
      id,
      type: "button",
      class: `mj-orb mj-orb-${size}`,
      "data-state": state,
      "aria-label": ariaLabel,
      onClick,
    }, [
      el("span", { class: "mj-orb-halo", "aria-hidden": "true" }),
      el("span", { class: "mj-orb-ring", "aria-hidden": "true" }),
      el("span", { class: "mj-orb-core", "aria-hidden": "true" }, [
        el("span", { class: "mj-orb-gloss" }),
        el("img", { class: "mj-orb-logo mj-logo-dark", src: "../mj-dark.png", alt: "" }),
        el("img", { class: "mj-orb-logo mj-logo-light", src: "../mj-light.png", alt: "" }),
      ]),
    ]);
    node.setState = (next) => {
      node.dataset.state = next || "idle";
    };
    return node;
  };

  const Tooltip = ({ text, children }) =>
    el("span", { class: "mj-tip", "data-tip": text }, children);

  const Sheet = ({ title, subtitle, body, onClose, id } = {}) => {
    const backdrop = el("div", {
      id,
      class: "mj-sheet-backdrop",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": title || "Panel",
      onClick: (e) => {
        if (e.target === backdrop && onClose) onClose();
      },
    }, [
      el("div", { class: "mj-sheet" }, [
        el("div", { class: "mj-sheet-head" }, [
          el("div", {}, [
            title ? el("h3", { text: title }) : null,
            subtitle ? el("p", { class: "mj-muted", text: subtitle }) : null,
          ]),
          onClose ? Button({ variant: "ghost", iconName: "close", ariaLabel: "Close", onClick: onClose }) : null,
        ]),
        el("div", { class: "mj-sheet-body" }, body),
      ]),
    ]);
    return backdrop;
  };

  const Dialog = ({ title, message, confirmLabel = "Confirm", cancelLabel = "Cancel", tone = "primary", onConfirm, onCancel } = {}) => {
    const backdrop = el("div", {
      class: "mj-dialog-backdrop",
      role: "alertdialog",
      "aria-modal": "true",
      "aria-label": title || "Confirm",
    }, [
      el("div", { class: "mj-dialog" }, [
        el("h3", { text: title }),
        el("p", { class: "mj-muted", text: message }),
        el("div", { class: "mj-dialog-actions" }, [
          Button({ label: cancelLabel, variant: "secondary", onClick: () => { backdrop.remove(); if (onCancel) onCancel(); } }),
          Button({ label: confirmLabel, variant: tone === "danger" ? "danger" : "primary", onClick: () => { backdrop.remove(); if (onConfirm) onConfirm(); } }),
        ]),
      ]),
    ]);
    return backdrop;
  };

  let toastTimer = null;
  function Toast(message, tone = "info") {
    let host = document.getElementById("mjToastHost");
    if (!host) {
      host = el("div", { id: "mjToastHost", class: "mj-toast-host", role: "status", "aria-live": "polite" });
      document.body.append(host);
    }
    host.replaceChildren(
      el("div", { class: `mj-toast mj-toast-${tone}` }, [
        el("span", { text: message }),
      ]),
    );
    host.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      host.hidden = true;
    }, 3400);
  }

  const Stepper = ({ steps = [], id } = {}) =>
    el("div", { id, class: "mj-stepper", role: "list" }, steps.map((s, idx) =>
      el("div", {
        class: `mj-step${s.status === "done" ? " is-done" : s.status === "active" ? " is-active" : s.status === "error" ? " is-error" : ""}`,
        role: "listitem",
      }, [
        el("div", {
          class: "mj-step-node",
          html: s.status === "done" ? icon("check", 14) : String(idx + 1),
        }),
        el("div", { class: "mj-step-body" }, [
          el("b", { text: s.title }),
          s.detail ? el("small", { text: s.detail }) : null,
        ]),
      ]),
    ));

  window.MJUI = {
    el,
    Button,
    Toggle,
    Segmented,
    Sheet,
    Card,
    SidebarItem,
    Toast,
    Dialog,
    Tooltip,
    Waveform,
    Orb,
    Stepper,
    Skeleton,
    Kbd,
    Badge,
  };
})();
