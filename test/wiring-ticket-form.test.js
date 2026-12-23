const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { createBrowser, make, FakeElement } = require("./helpers/fake-dom");

const HELP = "helpdesk.yourcompany.example.com";
const FILES = ["lib/ticket-logic.js", "ticket/content.js"];
const IDS = {
  store: "udf_store_field", phone: "udf_phone_field", order: "udf_order_field",
  reason: "udf_reason_field", resolution: "udf_resolution_field",
};
const DATA = {
  orderID: "1234",
  phoneNum: "01000000000",
  dashboardStoreName: "Branch Two",
  extractedNote: `KEYWORD <b>bold</b> & more`,
};

/** builds the helpdesk's form; `ready` controls whether the editor frame exists yet */
function formPage({ storage = { ticketTransfer: DATA }, withForm = true } = {}) {
  const b = createBrowser({ host: HELP, files: FILES, storage });
  const d = b.document;
  const els = {};
  if (withForm) addForm(b, els);
  b.run();
  return { b, els, addForm: () => addForm(b, els) };
}

function addForm(b, els) {
  const d = b.document;
  els.phone = make(d, null, "input", { id: IDS.phone });
  els.order = make(d, null, "input", { id: IDS.order });
  // Select2: hidden <select> + visible container
  els.store = make(d, null, "select", { id: IDS.store });
  els.store.options = [
    { text: "Branch One - label in ticket form", value: "11" },
    { text: "Branch Two - label in ticket form", value: "22" },
  ];
  els.storeUi = make(d, null, "div", { id: "s2id_" + IDS.store });
  els.storeChosen = make(d, els.storeUi, "span", { className: "select2-chosen" });
  els.reason = make(d, null, "input", { id: IDS.reason });
  els.resolution = make(d, null, "input", { id: IDS.resolution });
  els.resolutionUi = make(d, null, "div", { id: "s2id_" + IDS.resolution });
  els.resolutionChosen = make(d, els.resolutionUi, "span", { className: "select2-chosen" });
  // rich-text editor iframe
  els.frame = make(d, null, "iframe", { className: "editor-frame" });
  els.body = new FakeElement("body", d);
  els.body.innerHTML = "<br>";
  els.frame.contentDocument = { body: els.body };
}

describe("ticket form side", () => {
  test("fills text fields, editor, dropdowns, then stops and clears the stored data", () => {
    const { b, els } = formPage();
    assert.equal(b.intervals.size, 1);
    b.tick();

    assert.equal(els.phone.value, "01000000000");
    assert.equal(els.order.value, "1234");
    assert.equal(els.store.value, "22", "hidden select gets the option's value");
    assert.equal(els.storeChosen.innerText, "Branch Two - label in ticket form");
    assert.equal(els.reason.value, "Default reason shown in the dropdown");
    assert.equal(els.resolution.value, "N/A");
    assert.equal(els.resolutionChosen.innerText, "N/A");

    assert.equal(b.intervals.size, 0, "loop stopped once the values settled");
    assert.ok(b.store.ticketTransfer, "data is kept until the delayed clean-up");
    b.flushTimeouts();
    assert.equal(b.store.ticketTransfer, undefined);
  });

  test("the note is escaped before it goes into the editor (injection regression)", () => {
    const { b, els } = formPage();
    b.tick();
    assert.equal(els.body.innerHTML, "<div>KEYWORD &lt;b&gt;bold&lt;/b&gt; &amp; more</div>");
    assert.ok(els.body.dispatched.includes("input") && els.body.dispatched.includes("keyup"));
  });

  test("an editor that already contains the keyword is not overwritten", () => {
    const { b, els } = formPage();
    els.body.innerHTML = "<div>KEYWORD typed by the agent</div>";
    b.tick();
    assert.equal(els.body.innerHTML, "<div>KEYWORD typed by the agent</div>");
  });

  test("does not rewrite fields that already hold the value (no event storm)", () => {
    const { b, els } = formPage();
    els.phone.value = DATA.phoneNum;
    b.tick();
    assert.ok(!els.phone.dispatched.includes("change"));
    assert.ok(els.order.dispatched.includes("change"));
  });

  test("unknown store: the store field is left alone, the rest is still filled", () => {
    const { b, els } = formPage({ storage: { ticketTransfer: { ...DATA, dashboardStoreName: "Nowhere" } } });
    b.tick();
    assert.equal(els.store.value, "");
    assert.equal(els.phone.value, DATA.phoneNum);
  });

  test("waits until the form exists, then fills it", () => {
    const { b, els, addForm } = formPage({ withForm: false });
    b.tick();
    b.tick();
    assert.equal(b.intervals.size, 1, "still waiting");
    addForm();
    b.tick();
    assert.equal(els.phone.value, DATA.phoneNum);
    assert.equal(b.intervals.size, 0);
  });

  test("gives up after the configured number of attempts", () => {
    const { b } = formPage({ withForm: false });
    for (let i = 0; i < 31; i++) b.tick();
    assert.equal(b.intervals.size, 0);
  });

  test("nothing stored -> nothing happens", () => {
    const { b } = formPage({ storage: {} });
    assert.equal(b.intervals.size, 0);
  });

  test("does not run on the dashboard host", () => {
    const b = createBrowser({ host: "dashboard.yourcompany.example.com", files: FILES, storage: { ticketTransfer: DATA } });
    b.run();
    assert.equal(b.intervals.size, 0);
  });
});
