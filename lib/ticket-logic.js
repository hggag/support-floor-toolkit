/**
 * Pure logic of the order → ticket transfer (no DOM, no chrome.* access), so it
 * can be unit-tested in plain Node. In the browser this file is loaded before
 * ticket/content.js and exposes one global: `OTITicket`.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.OTITicket = api;
})(typeof self !== "undefined" ? self : globalThis, function () {
  /** Escapes text so it can be placed safely inside HTML. */
  function escapeHtml(value) {
    if (value === null || value === undefined) return "";
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /**
   * Looks up the label a store has in the ticket form's dropdown.
   * Matching ignores case and surrounding spaces; unknown names (and names such
   * as "constructor") give "".
   *
   * @param {Object<string,string>} mapping dashboard store name -> dropdown label
   */
  function findStoreLabel(mapping, dashboardStoreName) {
    const wanted = String(dashboardStoreName || "").trim().toLowerCase();
    if (!wanted) return "";
    const key = Object.keys(mapping).find((k) => k.trim().toLowerCase() === wanted);
    return key ? mapping[key] : "";
  }

  /**
   * Finds the value to store in the hidden <select> behind a Select2 dropdown:
   * the value of the option whose visible text (or value) equals `text`.
   * Falls back to `text` itself when there is no such option.
   *
   * @param {{text:string, value:string}[]} options
   */
  function resolveOptionValue(options, text) {
    const wanted = String(text).trim();
    const option = (options || []).find((o) => String(o.text).trim() === wanted || o.value === text);
    return option ? option.value : text;
  }

  /**
   * Given [{ text, next }] (a paragraph and the text of the element after it),
   * returns the trimmed `next` of the first paragraph that contains `label`.
   */
  function valueAfterLabel(pairs, label) {
    const found = (pairs || []).find((p) => String(p.text || "").includes(label));
    return found && found.next ? String(found.next).trim() : "";
  }

  /** The first admin note that contains the marker, or `fallback`. */
  function pickAdminNote(paragraphTexts, marker, fallback) {
    for (const text of paragraphTexts || []) {
      if (String(text).includes(marker)) return String(text).trim();
    }
    return fallback;
  }

  /** Should the description editor be filled? Only when it is empty or doesn't have the note yet. */
  function shouldFillNote(currentHtml, keyword) {
    const html = String(currentHtml || "").trim();
    return html === "" || html === "<br>" || !html.includes(keyword);
  }

  /** HTML for the description editor. The note comes from a web page, so it is escaped. */
  function buildNoteHtml(note) {
    return `<div>${escapeHtml(note)}</div>`;
  }

  /** The transfer is finished once both text fields hold the transferred values. */
  function isTransferComplete(fieldValues, data) {
    return fieldValues.phone === data.phoneNum && fieldValues.order === data.orderID;
  }

  return {
    escapeHtml,
    findStoreLabel,
    resolveOptionValue,
    valueAfterLabel,
    pickAdminNote,
    shouldFillNote,
    buildNoteHtml,
    isTransferComplete,
  };
});
