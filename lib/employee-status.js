/**
 * Pure logic of the staff-status widget (no DOM, no chrome.* access): reading
 * the orders table and deciding who is "on an order" or "out". Shared by the
 * floating widget (employees/content.js) and the popup (employees/popup.js).
 * Exposes one global in the browser: `OTIStatus`.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.OTIStatus = api;
})(typeof self !== "undefined" ? self : globalThis, function () {
  const clean = (v) => String(v == null ? "" : v).trim().toLowerCase();

  /** Index of the first header that contains `headerText`, or -1. */
  function findColumnIndex(headerTexts, headerText) {
    return (headerTexts || []).findIndex((h) => String(h).trim().includes(headerText));
  }

  /**
   * Chooses the order-number and assigned-admin columns by header text, so the
   * scraper survives a change in column order. Falls back to fixed positions
   * when a header can't be found (e.g. the site changed its wording).
   *
   * @param {string[]} headerTexts
   * @param {{orderHeader:string, adminHeader:string, orderFallback:number, adminFallback:number}} cfg
   */
  function pickColumns(headerTexts, cfg) {
    const order = findColumnIndex(headerTexts, cfg.orderHeader);
    const admin = findColumnIndex(headerTexts, cfg.adminHeader);
    return {
      orderCol: order !== -1 ? order : cfg.orderFallback,
      adminCol: admin !== -1 ? admin : cfg.adminFallback,
    };
  }

  /**
   * Turns table rows (arrays of cell texts) into [{ orderNo, adminName }].
   * Rows without an order number or without an assigned admin are skipped.
   */
  function parseOrderRows(rows, { orderCol, adminCol }) {
    const orders = [];
    for (const cells of rows || []) {
      const orderNo = cells[orderCol] === undefined ? "" : String(cells[orderCol]).trim();
      const adminName = cells[adminCol] === undefined ? "" : String(cells[adminCol]).trim();
      if (orderNo && adminName) orders.push({ orderNo, adminName });
    }
    return orders;
  }

  /** Convenience: headers + rows + config -> orders. */
  function parseOrdersTable(headerTexts, rows, cfg) {
    return parseOrderRows(rows, pickColumns(headerTexts, cfg));
  }

  /**
   * Two names match when one contains the other (ignoring case and spaces).
   * An empty name never matches — otherwise it would match everybody.
   */
  function namesMatch(a, b) {
    const x = clean(a);
    const y = clean(b);
    if (!x || !y) return false;
    return x.includes(y) || y.includes(x);
  }

  /**
   * Combines the staff list with the orders on the page.
   * - each employee gets the first order assigned to a matching admin (or null)
   * - employees on an order come first, "out" employees last; otherwise the
   *   original order of the list is kept
   *
   * @returns {{items:{emp:object, orderNo:string|null}[], inCount:number, outCount:number}}
   */
  function buildStatusList(employees, orders) {
    const items = (employees || []).map((emp) => {
      const active = (orders || []).find((o) => namesMatch(o.adminName, emp.name));
      return { emp, orderNo: active ? active.orderNo : null };
    });

    const inCount = items.filter((i) => i.orderNo).length;
    items.sort((a, b) => (a.orderNo ? 0 : 1) - (b.orderNo ? 0 : 1));
    return { items, inCount, outCount: items.length - inCount };
  }

  return { findColumnIndex, pickColumns, parseOrderRows, parseOrdersTable, namesMatch, buildStatusList };
});
