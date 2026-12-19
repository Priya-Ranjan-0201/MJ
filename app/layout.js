const { setTimeout: sleep } = require("node:timers/promises");
const { siteWindow, reposition } = require("./workspace");

function layoutArea(screen, number = 1, platform = process.platform) {
  const primary = screen.getPrimaryDisplay();
  const others = screen
    .getAllDisplays()
    .filter((d) => d.id !== primary.id)
    .sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y);
  const display = [primary, ...others][number - 1];
  if (!display) throw Error("Monitor " + number + " is not connected.");
  return platform === "win32"
    ? screen.dipToScreenRect(null, display.workArea)
    : display.workArea;
}

function cells(area, count, flip = false, split = Math.floor(area.width / 2)) {
  const { x, y, width, height } = area;
  const half = Math.floor(height / 2);
  const left = { x, y, width: split, height };
  const right = { x: x + split, y, width: width - split, height };
  const [a, b] = flip ? [right, left] : [left, right];
  const top = (column) => ({ ...column, height: half });
  const bottom = (column) => ({
    ...column,
    y: y + half,
    height: height - half,
  });
  if (count === 2) return [a, b];
  if (count === 3) return [a, top(b), bottom(b)];
  if (count === 4) return [top(a), top(b), bottom(a), bottom(b)];
  throw Error("Choose two to four different apps.");
}

// Fixed-size windows are fine if they fit their cell. Some apps, e.g. Paint,
// need more than half a display. Adjust the shared divider at most once.
function fits(rect, box) {
  return (
    rect &&
    rect.width > 0 &&
    rect.height > 0 &&
    rect.x >= box.x - 8 &&
    rect.y >= box.y - 8 &&
    rect.x + rect.width <= box.x + box.width + 8 &&
    rect.y + rect.height <= box.y + box.height + 8
  );
}
async function arrange(entries, area, flip, check) {
  let boxes = cells(area, entries.length, flip);
  for (let pass = 0; pass < 2; pass++) {
    let low = 1,
      high = area.width - 1,
      ok = true;
    for (const [i, entry] of entries.entries()) {
      await check();
      const box = boxes[i];
      const measured = await entry.move(box, check);
      if (!measured) throw Error("Could not measure a window.");
      if (!fits(measured, box)) {
        ok = false;
        if (box.x === area.x) low = Math.max(low, measured.width);
        else high = Math.min(high, area.width - measured.width);
      }
    }
    await check();
    if (ok) return;
    if (low > high) break;
    boxes = cells(
      area,
      entries.length,
      flip,
      Math.max(low, Math.min(high, Math.floor(area.width / 2))),
    );
  }
  throw Error("These windows don't fit on this monitor.");
}

async function resolveWindow(name, { find, open, check, delay = sleep }) {
  await check();
  const existing = await find(name);
  if (existing) return existing;
  await check();
  await open(name);
  for (let i = 0; i < 24; i++) {
    await delay(180);
    await check();
    const entry = await find(name);
    if (entry) return entry;
  }
  throw Error("Could not find a window for " + name + ".");
}

// Only one undo record, kept in memory. Never find a replacement by name for
// a closed window, or close an app that was started for this layout.
class Layouts {
  constructor(now = () => performance.now()) {
    this.now = now;
    this.recent = [];
  }
  opened(name) {
    this.recent = this.recent.filter((item) => item.name !== name).slice(-1);
    this.recent.push({ name, at: this.now() });
  }
  async run(request, ctx) {
    if (request.kind === "pair") {
      const recent = this.recent.filter((item) => this.now() - item.at < 60000);
      if (recent.length !== 2) return "Which two apps should I arrange?";
      request = {
        ...request,
        kind: "layout",
        apps: recent.map((item) => item.name),
      };
      ctx = {
        ...ctx,
        open: () => {
          throw Error("One of those apps closed. Please name both apps.");
        },
      };
    }
    const { kind } = request;
    const { check } = ctx;
    const previous = this.last;
    const fresh = ["layout", "group", "workspace"].includes(kind);
    if (!fresh && !previous) throw Error("Arrange two or more windows first.");
    const monitor = fresh ? request.monitor : previous.monitor;
    const area = kind !== "undo" && ctx.area(monitor);
    const entries = [];
    let names = fresh ? request.apps : previous.names;
    if (kind === "workspace") {
      cells(area, request.slots.length);
      names = request.slots.map((s) => s.site || s.app);
      // Bind existing apps before launching sites so a new Chrome window
      // cannot be mistaken for the original Chrome app slot.
      const bound = await Promise.all(
        request.slots.map(async (s) => (s.app ? ctx.find(s.app) : null)),
      );
      for (const [i, s] of request.slots.entries()) {
        await check();
        ctx.progress?.(i + 1, request.slots.length, names[i]);
        entries.push(
          bound[i] ||
            (s.site
              ? await siteWindow(s.site, ctx)
              : await resolveWindow(s.app, ctx)),
        );
      }
    } else if (kind === "reposition") {
      const ordered = reposition(previous, request);
      names = ordered.names;
      entries.push(...ordered.entries);
    } else if (kind === "group") {
      await check();
      entries.push(...(await ctx.group(request.app)));
      if (request.both && entries.length !== 2)
        return "Which two windows should I use? Please keep two open.";
      if (entries.length < 2 || entries.length > 4)
        throw Error("Open two to four separate windows of that app first.");
    } else if (fresh) {
      cells(area, request.apps.length);
      for (const name of request.apps)
        entries.push(await resolveWindow(name, ctx));
    } else entries.push(...previous.entries);
    if (new Set(entries.map((e) => e.id)).size !== entries.length)
      throw Error("Choose different windows for each position.");
    const saved = [];
    for (const entry of entries) {
      await check();
      saved.push(await entry.save());
    }
    const flip =
      kind === "swap" ? !previous.flip : kind === "reposition" && previous.flip;
    const touched = new Set();
    try {
      if (kind === "undo") {
        for (const [i, entry] of entries.entries()) {
          await check();
          touched.add(i);
          await entry.restore(previous.saved[i]);
        }
        this.last = null;
        return "Previous layout restored";
      }
      await arrange(
        entries.map((entry, i) => ({
          move: (box, check) => {
            touched.add(i);
            return entry.move(box, check);
          },
        })),
        area,
        flip,
        check,
      );
      this.last = { entries, saved, flip, monitor, names };
      return kind === "swap"
        ? "Window sides swapped"
        : entries.length + " windows arranged";
    } catch (error) {
      // On Stop or a human takeover, yield immediately, even during rollback.
      let partial = false;
      for (const i of [...touched].reverse()) {
        await check();
        try {
          await entries[i].restore(saved[i]);
        } catch {
          partial = true;
        }
      }
      if (partial)
        throw Error("A window changed. Could not restore every position.");
      throw error;
    }
  }
}
module.exports = { Layouts, layoutArea, cells };
