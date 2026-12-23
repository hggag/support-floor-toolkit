const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { createBrowser, make } = require("./helpers/fake-dom");

const FILES = ["lib/employee-status.js", "employees/content.js"];
const SAMPLE = [
  { id: "1", name: "Sample A" },
  { id: "2", name: "Sample B" },
];

/** an orders table: columns Order No (0), Assigned Admin (2) */
function ordersPage({ storage = {}, fetchResult = SAMPLE, rows } = {}) {
  const b = createBrowser({ host: "dashboard.yourcompany.example.com", files: FILES, storage, fetchResult });
  const d = b.document;
  const table = make(d, null, "table");
  const thead = make(d, table, "thead");
  const hr = make(d, thead, "tr");
  ["Order No", "Date", "Assigned Admin"].forEach((t) => make(d, hr, "th", { textContent: t }));
  const tbody = make(d, table, "tbody");
  for (const r of rows || [["501", "today", "Sample B"], ["502", "today", ""]]) {
    const tr = make(d, tbody, "tr");
    r.forEach((t) => make(d, tr, "td", { textContent: t }));
  }
  b.run();
  return b;
}

// objects created inside the vm sandbox have another Object prototype; compare plain copies
const plain = (v) => JSON.parse(JSON.stringify(v));
const flush = () => new Promise((r) => setImmediate(r));
const names = (b) => b.document.querySelectorAll(".employee-item").map((row) => row.children.map((c) => c.textContent));

describe("employees widget", () => {
  test("adds the widget once", () => {
    const b = ordersPage();
    assert.equal(b.document.querySelectorAll("#oti-floating-widget-container").length, 1);
    b.run(); // a second injection must not duplicate it
    assert.equal(b.document.querySelectorAll("#oti-floating-widget-container").length, 1);
  });

  test("answers the popup's getOrdersData message with the orders on the page", () => {
    const b = ordersPage();
    assert.equal(b.messageListeners.length, 1);
    let reply;
    b.messageListeners[0]({ action: "getOrdersData" }, {}, (r) => (reply = r));
    assert.deepEqual(plain(reply), { orders: [{ orderNo: "501", adminName: "Sample B" }] });
  });

  test("ignores unknown messages", () => {
    const b = ordersPage();
    let called = false;
    b.messageListeners[0]({ action: "other" }, {}, () => (called = true));
    assert.equal(called, false);
  });

  test("opening the list shows who is on an order first, and the counts", async () => {
    const b = ordersPage({ storage: { employees: SAMPLE } });
    b.document.getElementById("oti-floating-btn").click();
    await flush();
    assert.deepEqual(names(b), [["Sample B", "طلب #501"], ["Sample A", "OUT"]]);
    assert.equal(b.document.getElementById("oti-count-in").textContent, 1);
    assert.equal(b.document.getElementById("oti-count-out").textContent, 1);
    assert.equal(b.document.getElementById("oti-floating-modal").style.display, "block");
  });

  test("first run: the list is seeded from employees.json and saved", async () => {
    const b = ordersPage({ storage: {}, fetchResult: SAMPLE });
    b.document.getElementById("oti-floating-btn").click();
    await flush();
    assert.deepEqual(b.store.employees, SAMPLE);
    assert.equal(names(b).length, 2);
  });

  test("clicking the button again closes the list", () => {
    const b = ordersPage({ storage: { employees: SAMPLE } });
    const btn = b.document.getElementById("oti-floating-btn");
    btn.click();
    btn.click();
    assert.equal(b.document.getElementById("oti-floating-modal").style.display, "none");
  });

  test("manage view: add and delete employees", () => {
    const b = ordersPage({ storage: { employees: SAMPLE } });
    b.document.getElementById("oti-manage-btn").click();
    const input = b.document.getElementById("oti-new-emp-input");
    input.value = "  New Person ";
    b.document.getElementById("oti-add-emp-btn").click();
    assert.equal(b.store.employees.length, 3);
    assert.equal(b.store.employees[2].name, "New Person");
    assert.equal(input.value, "");

    // empty input adds nothing
    input.value = "   ";
    b.document.getElementById("oti-add-emp-btn").click();
    assert.equal(b.store.employees.length, 3);

    const del = b.document.querySelectorAll(".oti-delete-btn")[0];
    del.onclick();
    assert.deepEqual(b.store.employees.map((e) => e.name), ["Sample B", "New Person"]);
  });

  test("names are shown as text, never as HTML", async () => {
    const evil = [{ id: "9", name: "<img src=x onerror=alert(1)>" }];
    const b = ordersPage({ storage: { employees: evil } });
    b.document.getElementById("oti-floating-btn").click();
    await flush();
    const row = b.document.querySelectorAll(".employee-item")[0];
    assert.equal(row.children[0].textContent, "<img src=x onerror=alert(1)>");
    assert.equal(row.innerHTML, "");
  });

  test("an empty staff list shows a message and zero counts", async () => {
    const b = ordersPage({ storage: {}, fetchResult: [] });
    b.document.getElementById("oti-floating-btn").click();
    await flush();
    assert.equal(b.document.querySelectorAll(".oti-empty").length, 1);
    assert.equal(b.document.getElementById("oti-count-in").textContent, 0);
  });

  test("a page without the orders table gives no orders and does not crash", () => {
    const b = createBrowser({ host: "dashboard.yourcompany.example.com", files: FILES, storage: { employees: SAMPLE } });
    b.run();
    let reply;
    b.messageListeners[0]({ action: "getOrdersData" }, {}, (r) => (reply = r));
    assert.deepEqual(plain(reply), { orders: [] });
  });

  test("columns are found by header text even when the order changed", () => {
    const b = createBrowser({ host: "x", files: FILES });
    const d = b.document;
    const table = make(d, null, "table");
    const hr = make(d, make(d, table, "thead"), "tr");
    ["Assigned Admin", "Order No"].forEach((t) => make(d, hr, "th", { textContent: t }));
    const tr = make(d, make(d, table, "tbody"), "tr");
    ["Sample A", "77"].forEach((t) => make(d, tr, "td", { textContent: t }));
    b.run();
    let reply;
    b.messageListeners[0]({ action: "getOrdersData" }, {}, (r) => (reply = r));
    assert.deepEqual(plain(reply.orders), [{ orderNo: "77", adminName: "Sample A" }]);
  });

  test("dragging the button saves its position and does not open the list", () => {
    const b = ordersPage({ storage: { employees: SAMPLE } });
    const btn = b.document.getElementById("oti-floating-btn");
    btn.dispatchEvent({ type: "pointerdown", clientX: 10, clientY: 10, button: 0, pointerId: 1 });
    btn.dispatchEvent({ type: "pointermove", clientX: 60, clientY: 40, pointerId: 1, preventDefault() {} });
    btn.dispatchEvent({ type: "pointerup", pointerId: 1 });
    assert.ok(b.store.widgetPos, "position saved");
    btn.click(); // the click that follows a drag is swallowed
    assert.notEqual(b.document.getElementById("oti-floating-modal").style.display, "block");
    b.flushTimeouts();
    btn.click();
    assert.equal(b.document.getElementById("oti-floating-modal").style.display, "block");
  });
});
