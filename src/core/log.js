// Logging with a debug switch. Turn on with settings.debug or
// localStorage["hqol:debug"] = "1".

function storageFlag() {
  try {
    return localStorage.getItem("hqol:debug") === "1";
  } catch {
    return false;
  }
}

let debug = storageFlag();

/** Debug is on if the setting is on or localStorage["hqol:debug"] = "1". */
export function setDebug(on) {
  debug = !!on || storageFlag();
}

export const log = {
  debug: (...a) => debug && console.debug("[hqol]", ...a),
  info: (...a) => console.info("[hqol]", ...a),
  warn: (...a) => console.warn("[hqol]", ...a),
  error: (...a) => console.error("[hqol]", ...a),
};
