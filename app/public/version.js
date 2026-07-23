/* `var` + globalThis so bundled modules (strict) can read build metadata without ReferenceError. */
var version = {
  version: "0.0.0",
  branch: "master",
  git: "aaaaaaa"
};
if (typeof globalThis !== "undefined") {
  globalThis.__APP_VERSION__ = version;
}
