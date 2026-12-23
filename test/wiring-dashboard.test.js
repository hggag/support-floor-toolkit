const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { createBrowser, make } = require("./helpers/fake-dom");

const DASH = "dashboard.yourcompany.example.com";
const HELP = "helpdesk.yourcompany.example.com";
const FILES = ["lib/ticket-logic.js", "ticket/content.js"];

function dashboardPage(host = DASH, { note = "KEYWORD from admin" } = {}) {
  const b = createBrowser({ host, files: FILES });
  const d = b.document;
  const col = make(d, null, "div", { className: "col-3" });
  make(d, col, "p", { className: "font-weight-bold", innerText: " 1234 " });
  const info = make(d, null, "div");
  make(d, info, "p", { innerText: "Customer Number" });
  make(d, info, "p", { innerText: " 01000000000 " });
  make(d, info, "p", { innerText: "Store" });
  make(d, info, "p", { innerText: "Branch Two" });
  const notes = make(d, null, "div", { id: "notes-accordion" });
  make(d, notes, "p", { innerText: "something else" });
  if (note) make(d, notes, "p", { innerText: note });
  b.run();
  return b;
}

describe("dashboard side", () => {
  test("adds the floating menu with one button per configured template", () => {
    const b = dashboardPage();
    const sub = b.document.querySelectorAll(".oti-sub-btn");
    assert.equal(sub.length, 2);
    assert.equal(b.document.querySelectorAll(".oti-main-btn").length, 1);
    // the first configured button is the last child (wrapper is column-reverse)
    const labels = sub.map((s) => s.textContent);
    assert.ok(labels[0].includes("Escalation") && labels[1].includes("Cancel"));
  });

  test("a button stores the order's data, then opens the ticket form with its template", () => {
    const b = dashboardPage();
    const cancel = b.document.querySelectorAll(".oti-sub-btn").find((s) => s.textContent.includes("Cancel"));
    cancel.click();
    assert.deepEqual(b.store.ticketTransfer, {
      orderID: "1234",
      phoneNum: "01000000000",
      dashboardStoreName: "Branch Two",
      extractedNote: "KEYWORD from admin",
    });
    assert.equal(b.opened.length, 1);
    assert.equal(
      b.opened[0].url,
      `https://${HELP}/app/YOUR_PORTAL/ui/requests/add?reqTemplate=YOUR_TEMPLATE_ID_CANCEL`
    );
    assert.equal(b.opened[0].target, "_blank");
  });

  test("the other button uses the other template", () => {
    const b = dashboardPage();
    b.document.querySelectorAll(".oti-sub-btn").find((s) => s.textContent.includes("Escalation")).click();
    assert.match(b.opened[0].url, /reqTemplate=YOUR_TEMPLATE_ID_ESCALATE$/);
  });

  test("uses the fallback note when no admin note contains the marker", () => {
    const b = dashboardPage(DASH, { note: "" });
    b.document.querySelectorAll(".oti-sub-btn")[0].click();
    assert.equal(b.store.ticketTransfer.extractedNote, "KEYWORD //");
  });

  test("the window is opened only after the data was saved", () => {
    const b = dashboardPage();
    let openedBeforeSave = false;
    const realSet = b.chrome.storage.local.set;
    b.chrome.storage.local.set = (obj, cb) => {
      openedBeforeSave = b.opened.length > 0;
      realSet(obj, cb);
    };
    b.document.querySelectorAll(".oti-sub-btn")[0].click();
    assert.equal(openedBeforeSave, false);
    assert.equal(b.opened.length, 1);
  });

  test("main button toggles the menu, and a click elsewhere closes it", () => {
    const b = dashboardPage();
    const main = b.document.querySelector(".oti-main-btn");
    const wrapper = b.document.querySelector(".oti-options-wrapper");
    main.click();
    assert.ok(main.classList.contains("open") && wrapper.classList.contains("open"));
    b.document.dispatchEvent({ type: "click" });
    assert.ok(!main.classList.contains("open") && !wrapper.classList.contains("open"));
  });

  test("does nothing on other hosts (exact host comparison)", () => {
    for (const host of ["evil.com", DASH + ".evil.com", "x" + DASH, "yourcompany.example.com"]) {
      const b = dashboardPage(host);
      assert.equal(b.document.querySelectorAll(".oti-main-btn").length, 0, host);
      assert.equal(b.document.head.children.length, 0, host);
    }
  });
});
