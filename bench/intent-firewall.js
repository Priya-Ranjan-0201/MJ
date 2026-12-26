#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const DATA_DIR = path.resolve("benchmarks/intent-firewall/data");
const files = fs.existsSync(DATA_DIR) ? fs.readdirSync(DATA_DIR).filter((f) => f !== ".gitkeep" && f !== "README.md") : [];
if (files.length === 0) {
  console.log("dataset not present — see benchmarks/intent-firewall/data/README.md");
  process.exit(0);
}
console.log(JSON.stringify({ status: "READY_TO_EVAL", filesFound: files.length }));
