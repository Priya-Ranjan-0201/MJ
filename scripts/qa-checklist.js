#!/usr/bin/env node
"use strict";

/**
 * Release QA checklist printer covering manual Windows 11 desktop verification steps.
 */

const CHECKLIST = [
  { group: "Startup & UI", item: "Cold start opens MJ window cleanly with no console errors." },
  { group: "Startup & UI", item: "Ctrl+Space toggles compact orb <-> glass bar smoothly." },
  { group: "Startup & UI", item: "Ctrl+K command palette opens, searches, and responds to arrows/Enter/Esc." },
  { group: "Startup & UI", item: "Light, Dark, Auto, and High-Contrast themes meet WCAG AA contrast." },
  { group: "Voice & Hinglish", item: "Mic picker detects active mic and reports plain-language cause when muted." },
  { group: "Voice & Hinglish", item: "300 ms pre-roll preserves opening syllable; barge-in stops speech immediately." },
  { group: "Voice & Hinglish", item: "Kill phrases ('stop', 'ruko', 'रुको', 'bas karo') halt within < 200 ms." },
  { group: "Voice & Hinglish", item: "30-clip WER benchmark recorded honestly (EN/HI/Hinglish)." },
  { group: "Grounding & Tools", item: "Click accuracy harness passes at 100%, 125%, 150%, 200% DPI & multi-monitor." },
  { group: "Grounding & Tools", item: "File delete defaults to Recycle Bin; dry-run never executes side effects." },
  { group: "Safety & Privacy", item: "Irreversible actions require spoken 'yes, confirm' and cancel after 10 s timeout." },
  { group: "Safety & Privacy", item: "Model-supplied risk/approved/confirmed fields are stripped before review." },
  { group: "Safety & Privacy", item: "Prompt injection in hidden/off-screen text is flagged as untrusted DATA." },
  { group: "Safety & Privacy", item: "Audio never saved by default; screenshots kept in memory only." },
  { group: "Safety & Privacy", item: "MJ ignores its own LLMHF_INJECTED/LLKHF_INJECTED events during human-override watch." },
  { group: "Diagnostics", item: "`node scripts/doctor.js` reports Node, OS, RAM, disk, GPU, Ollama, STT/TTS, network." },
];

function printChecklist() {
  console.log("MJ 0.9.0-beta Release QA Checklist");
  console.log("==================================");
  let lastGroup = "";
  for (const row of CHECKLIST) {
    if (row.group !== lastGroup) {
      console.log(`\n[${row.group}]`);
      lastGroup = row.group;
    }
    console.log(`  [ ] ${row.item}`);
  }
  console.log("\nNote: Windows 10, macOS, and Linux are marked untested until physically verified.");
}

if (require.main === module) {
  printChecklist();
}

module.exports = { CHECKLIST, printChecklist };
