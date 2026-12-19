/**
 * Owner CLI check against real local Ollama:
 *   node scripts/mj-models.js check
 */
"use strict";

const { OllamaClient } = require("../app/router/ollama");
const { ModelRegistry } = require("../app/router/registry");

async function main() {
  const client = new OllamaClient();
  const reg = new ModelRegistry();
  const res = await reg.discoverFromOllama(client);
  if (!res.running) {
    console.log("Ollama server is not running at http://localhost:11434.");
    console.log("Start Ollama (e.g. `ollama serve`) and re-run `node scripts/mj-models.js check`.");
    process.exitCode = 0;
    return;
  }
  console.log(`Discovered ${res.added} installed Ollama model(s):`);
  for (const m of reg.list()) {
    const gb = (m.sizeBytes / 1024 ** 3).toFixed(2);
    console.log(`  - ${m.key} (${gb} GB, vision=${m.supportsVision}, tools=${m.supportsTools}, loaded=${m.loaded})`);
  }
}

main();
