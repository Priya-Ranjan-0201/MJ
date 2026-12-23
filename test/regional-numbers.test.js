"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseRegionalNumber } = require("../app/voice/regional-numbers");

test("#32: Bengali and Telugu number words (0-20) parse accurately", () => {
  assert.equal(parseRegionalNumber("শূন্য", "bn"), 0);
  assert.equal(parseRegionalNumber("পাঁচ", "bn"), 5);
  assert.equal(parseRegionalNumber("দশ", "bn"), 10);
  assert.equal(parseRegionalNumber("বিশ", "bn"), 20);
  assert.equal(parseRegionalNumber("egaro", "bn"), 11);

  assert.equal(parseRegionalNumber("సున్నా", "te"), 0);
  assert.equal(parseRegionalNumber("ఐదు", "te"), 5);
  assert.equal(parseRegionalNumber("పది", "te"), 10);
  assert.equal(parseRegionalNumber("ఇరవై", "te"), 20);
  assert.equal(parseRegionalNumber("pannendu", "te"), 12);

  assert.equal(parseRegionalNumber("unknown", "auto"), null);
});
