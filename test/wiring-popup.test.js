const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const { createBrowser, make, root } = require("./helpers/fake-dom");

const SAMPLE = [
  { id: "1", name: "Sample A" },
  { id: "2", name: "Sample B" },
];
const flush = () => new Promise((r) => setImmediate(r));

/** runs lib/employee-status.js + employees/popup.js like popup.html does */
function openPopup({ orders, employees = SAMPLE, lastError = undefined }) {
  const b = createBrowser({ host: "popup", files: ["lib/employee-status.js"], storage: employees ? { employees } : {} });
  const d = b.document;
  make(d, null, "div", { id: "activeEmployeesList" });
  make(d, null, "button", { id: "manageEmployeesBtn" });
  const sent = [];
  let optionsOpened = false;
  b.chrome.tabs = {
    query: (q, cb) => cb(orders === null ? [] : [{ id: 7 }]),
    sendMessage: (id, msg, cb) => { sent.push({ id, msg }); cb(orders ? { orders } : undefined); },
  };
  b.chrome.runtime.lastError = lastError;
  b.chrome.runtime.openOptionsPage = () => { optionsOpened = true; };
  b.run();
  vm.runInContext(fs.readFileSync(path.join(root, "employees/popup.js"), "utf8"), b.sandbox, { filename: "employees/popup.js" });
  d.dispatchEvent({ type: "DOMContentLoaded" });
  return { b, sent, optionsOpened: () => optionsOpened };
}

const rows = (b) => b.document.querySelectorAll(".employee-item").map((r) => r.children.map((c) => c.textContent));

describe("popup", () => {
  test("asks the active tab for its orders and lists who is on an order first", async () => {
    const { b, sent } = openPopup({ orders: [{ orderNo: "9", adminName: "Sample B" }] });
    await flush();
    assert.deepEqual(JSON.parse(JSON.stringify(sent[0])), { id: 7, msg: { action: "getOrdersData" } });
    assert.deepEqual(rows(b), [["Sample B", "طلب #9"], ["Sample A", "OUT"]]);
  });

  test("a tab that doesn't answer (not the orders page) shows everybody as OUT", async () => {
    const { b } = openPopup({ orders: undefined, lastError: { message: "no receiver" } });
    await flush();
    assert.deepEqual(rows(b), [["Sample A", "OUT"], ["Sample B", "OUT"]]);
  });

  test("no active tab still renders the list", async () => {
    const { b } = openPopup({ orders: null });
    await flush();
    assert.equal(rows(b).length, 2);
  });

  test("the manage button opens the options page", () => {
    const { b, optionsOpened } = openPopup({ orders: [] });
    b.document.getElementById("manageEmployeesBtn").click();
    assert.equal(optionsOpened(), true);
  });

  test("an empty staff list shows a message", async () => {
    const { b } = openPopup({ orders: [], employees: [] });
    await flush();
    assert.equal(b.document.getElementById("activeEmployeesList").children.length, 1);
    assert.equal(rows(b).length, 0);
  });
});
