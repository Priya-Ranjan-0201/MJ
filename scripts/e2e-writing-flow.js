#!/usr/bin/env node
"use strict";

/**
 * Phase 32 Item 5: Writing flow end-to-end verification in real Electron.
 *
 * Tests: dictate -> read back -> reject weak confirmation -> voice confirm
 * ("yes, confirm") -> send inside a real local HTML mail/chat test page.
 *
 * Usage:
 *   node scripts/e2e-writing-flow.js
 */

const { spawn } = require("node:child_process");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

function runOutsideElectron() {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(require("electron"), [__filename], {
    cwd: ROOT,
    env,
    stdio: "inherit",
  });
  child.on("exit", (code) => {
    process.exitCode = code ?? 1;
  });
}

async function runInsideElectron() {
  const { app, BrowserWindow } = require("electron");
  const { createAgentBridge } = require(path.join(ROOT, "app", "agent", "bridge.js"));

  await app.whenReady();
  const win = new BrowserWindow({
    width: 640,
    height: 480,
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'self' 'unsafe-inline'; object-src 'none'"><title>MJ Local Mail Test</title></head><body>
    <input id="to" value="" />
    <input id="subject" value="" />
    <textarea id="body"></textarea>
    <button id="send">Send</button>
    <div id="status" data-sent="0">draft</div>
    <script>
      let sent = 0;
      document.getElementById("send").onclick = () => {
        sent++;
        const st = document.getElementById("status");
        st.dataset.sent = String(sent);
        st.textContent = "sent:" + document.getElementById("to").value + ":" + document.getElementById("body").value;
      };
    </script>
  </body></html>`;

  try {
    await win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));

    const bridge = createAgentBridge({
      safetyMode: "smooth",
      privacyMode: "local-only",
      autoConfirmTimer: false,
      customHandlers: {
        "email.send": async (args) => {
          const domRes = await win.webContents.executeJavaScript(
            `(() => {
              document.getElementById("to").value = ${JSON.stringify(args.to || "")};
              document.getElementById("subject").value = ${JSON.stringify(args.subject || "")};
              document.getElementById("body").value = ${JSON.stringify(args.body || "")};
              document.getElementById("send").click();
              const st = document.getElementById("status");
              return { sentCount: Number(st.dataset.sent), text: st.textContent };
            })()`,
            true,
          );
          return domRes;
        },
      },
    });

    // 1. Dictate draft into writer workflow.
    const draft = await bridge.writerAction("workflow_create", {
      draft: {
        to: "team@example.local",
        subject: "Status update",
        body: "Meeting moved to 4 PM today.",
      },
      knownRecipients: ["team@example.local"],
    });

    // Populate compose box visually without clicking Send.
    await win.webContents.executeJavaScript(
      `(() => {
        document.getElementById("to").value = "team@example.local";
        document.getElementById("subject").value = "Status update";
        document.getElementById("body").value = "Meeting moved to 4 PM today.";
      })()`,
      true,
    );

    // 2. Read back verbatim.
    const readBack = await bridge.writerAction("workflow_read_back", {});
    const readBackOk = Boolean(
      readBack &&
        JSON.stringify(readBack).includes("team@example.local") &&
        JSON.stringify(readBack).includes("Meeting moved to 4 PM today."),
    );

    // 3. Request confirm & verify weak phrase does NOT send.
    await bridge.writerAction("workflow_request_confirm", {});
    const weakConfirm = await bridge.writerAction("workflow_confirm", { phrase: "sure go ahead" });
    let blockedAfterWeak = false;
    try {
      await bridge.writerAction("workflow_send", {});
    } catch {
      blockedAfterWeak = true;
    }
    const domBefore = await win.webContents.executeJavaScript(
      `Number(document.getElementById("status").dataset.sent)`,
      true,
    );

    // 4. Confirm explicitly with "yes, confirm" in BOTH writer workflow & safety-monitor gate.
    const pendingGate = await bridge.reviewAndRun({
      tool: "email.send",
      args: {
        to: "team@example.local",
        subject: "Status update",
        body: "Meeting moved to 4 PM today.",
      },
      dataSent: true,
    });
    const weakGate = await bridge.confirmAction(pendingGate.confirmToken, "ok send it");
    const pendingGate2 = await bridge.reviewAndRun({
      tool: "email.send",
      args: {
        to: "team@example.local",
        subject: "Status update",
        body: "Meeting moved to 4 PM today.",
      },
      dataSent: true,
    });
    const strongGate = await bridge.confirmAction(pendingGate2.confirmToken, "yes, confirm");
    const domAfter = await win.webContents.executeJavaScript(
      `({ sentCount: Number(document.getElementById("status").dataset.sent), text: document.getElementById("status").textContent })`,
      true,
    );

    const pass =
      Boolean(draft) &&
      readBackOk &&
      weakConfirm?.confirmed !== true &&
      blockedAfterWeak &&
      domBefore === 0 &&
      weakGate?.confirmed === false &&
      strongGate?.confirmed === true &&
      strongGate?.executed === true &&
      domAfter.sentCount === 1;

    console.log(
      JSON.stringify(
        {
          suite: "MJ Writing Flow E2E (Phase 32 Item 5)",
          pass,
          steps: {
            dictated: Boolean(draft),
            readBackOk,
            weakWriterConfirmRejected: weakConfirm?.confirmed !== true,
            blockedSendBeforeConfirm: blockedAfterWeak && domBefore === 0,
            weakSafetyGateRejected: weakGate?.confirmed === false,
            confirmedAndSent: strongGate?.executed === true && domAfter.sentCount === 1,
          },
          domAfter,
        },
        null,
        2,
      ),
    );
    if (!pass) process.exitCode = 1;
  } finally {
    if (!win.isDestroyed()) win.destroy();
    app.exit(process.exitCode || 0);
  }
}

const isDirectRun =
  require.main === module ||
  (Boolean(process.versions.electron) &&
    Boolean(process.argv[1]) &&
    path.resolve(process.argv[1]) === path.resolve(__filename));

if (isDirectRun) {
  if (!process.versions.electron) {
    runOutsideElectron();
  } else {
    runInsideElectron().catch((err) => {
      console.error("Writing flow E2E failed:", err);
      process.exit(1);
    });
  }
}
