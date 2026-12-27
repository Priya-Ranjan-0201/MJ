"use strict";

const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  DEFAULTS,
  listStorageUsage,
  rotateLogs,
  deleteWithConfirm,
} = require("../app/storage/manager");

describe("Storage manager & retention", () => {
  it("reports real sizes per category", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mj-storage-"));
    try {
      const logs = path.join(tmp, "logs");
      fs.mkdirSync(logs, { recursive: true });
      fs.writeFileSync(path.join(logs, "app.log"), Buffer.alloc(4096, 65));
      const report = listStorageUsage(tmp);
      const logsRow = report.items.find((i) => i.name === "logs");
      assert.equal(logsRow.bytes, 4096);
      assert.equal(logsRow.files, 1);
      assert.equal(report.totalBytes, 4096);
      assert.equal(DEFAULTS.maxLogBytes, 50 * 1024 * 1024);
      assert.equal(DEFAULTS.historyRetentionDays, 30);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("rotates oldest log files when total exceeds maxBytes", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mj-rot-"));
    try {
      const f1 = path.join(tmp, "old.log");
      const f2 = path.join(tmp, "new.log");
      fs.writeFileSync(f1, Buffer.alloc(1000, 1));
      fs.writeFileSync(f2, Buffer.alloc(1000, 2));
      fs.utimesSync(f1, new Date(1000), new Date(1000));
      fs.utimesSync(f2, new Date(2000), new Date(2000));

      const res = rotateLogs(tmp, 1200);
      assert.equal(res.ok, true);
      assert.equal(res.removed, 1);
      assert.equal(fs.existsSync(f1), false);
      assert.equal(fs.existsSync(f2), true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("fails closed on delete unless exact boolean confirmed === true and inside allowedRoot", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mj-del-"));
    try {
      const target = path.join(tmp, "cache.bin");
      fs.writeFileSync(target, "abc");

      assert.equal(deleteWithConfirm(target).error, "confirmation_required");
      assert.equal(deleteWithConfirm(target, { confirmed: "true" }).error, "confirmation_required");
      assert.equal(fs.existsSync(target), true);

      assert.equal(
        deleteWithConfirm(target, { confirmed: true, allowedRoot: path.join(tmp, "other") }).error,
        "outside_allowed_root",
      );
      assert.equal(fs.existsSync(target), true);

      const ok = deleteWithConfirm(target, { confirmed: true, allowedRoot: tmp });
      assert.equal(ok.ok, true);
      assert.equal(ok.deleted, true);
      assert.equal(fs.existsSync(target), false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
