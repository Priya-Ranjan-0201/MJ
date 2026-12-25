"use strict";

class NotSupportedError extends Error {
  constructor(method) {
    super(`MJ desktop automation (${method}) is not yet supported on macOS. Windows 11 is currently supported.`);
    this.name = "NotSupportedError";
    this.platform = "darwin";
  }
}

module.exports = {
  platform: "darwin",
  NotSupportedError,
  captureScreen: () => { throw new NotSupportedError("captureScreen"); },
  click: () => { throw new NotSupportedError("click"); },
  type: () => { throw new NotSupportedError("type"); },
  getForegroundWindow: () => { throw new NotSupportedError("getForegroundWindow"); },
  readUIATree: () => { throw new NotSupportedError("readUIATree"); },
};
