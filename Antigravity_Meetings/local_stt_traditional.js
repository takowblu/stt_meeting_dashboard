(function (root, factory) {
  const openCC = root?.OpenCC || (typeof require === "function" ? require("./vendor/opencc-js-1.4.2.js") : null);
  const api = factory(openCC);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.LocalSttTraditional = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (OpenCC) {
  "use strict";

  const converter = typeof OpenCC?.Converter === "function"
    ? OpenCC.Converter({ from: "cn", to: "twp" })
    : null;

  function toTraditionalText(value) {
    if (!converter) throw new Error("繁體中文轉換器尚未載入。");
    return converter(String(value ?? ""));
  }

  function toTraditionalSegments(segments) {
    if (!Array.isArray(segments)) return [];
    return segments.map(segment => ({
      ...segment,
      text: toTraditionalText(segment?.text)
    }));
  }

  return Object.freeze({
    ready: Boolean(converter),
    toTraditionalText,
    toTraditionalSegments
  });
});
