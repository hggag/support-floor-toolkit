const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const T = require("../lib/ticket-logic");

describe("escapeHtml", () => {
  test("escapes the five special characters", () => {
    assert.equal(T.escapeHtml(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });
  test("null / undefined give an empty string, numbers are stringified", () => {
    assert.equal(T.escapeHtml(null), "");
    assert.equal(T.escapeHtml(undefined), "");
    assert.equal(T.escapeHtml(42), "42");
  });
  test("escapes & first (no double escaping of its own output)", () => {
    assert.equal(T.escapeHtml("<"), "&lt;");
  });
});

describe("findStoreLabel", () => {
  const mapping = { "Branch One": "Label 1", " Branch Two ": "Label 2" };
  test("exact match", () => assert.equal(T.findStoreLabel(mapping, "Branch One"), "Label 1"));
  test("ignores case and surrounding spaces on both sides", () => {
    assert.equal(T.findStoreLabel(mapping, "  branch one "), "Label 1");
    assert.equal(T.findStoreLabel(mapping, "BRANCH TWO"), "Label 2");
  });
  test("unknown / empty names give an empty string", () => {
    assert.equal(T.findStoreLabel(mapping, "Nowhere"), "");
    assert.equal(T.findStoreLabel(mapping, ""), "");
    assert.equal(T.findStoreLabel(mapping, undefined), "");
  });
  test("only whole names match, not parts of a name", () => {
    assert.equal(T.findStoreLabel(mapping, "Branch"), "");
    assert.equal(T.findStoreLabel(mapping, "Branch One Extra"), "");
  });
  test("an empty name never matches, even if the mapping has an empty key", () => {
    assert.equal(T.findStoreLabel({ "": "oops", "  ": "oops2" }, ""), "");
    assert.equal(T.findStoreLabel({ "": "oops", "  ": "oops2" }, "   "), "");
  });
  test("prototype keys are not treated as stores (regression)", () => {
    for (const name of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      assert.equal(T.findStoreLabel(mapping, name), "", name);
    }
  });
});

describe("resolveOptionValue", () => {
  const options = [
    { text: " Alpha ", value: "1" },
    { text: "Beta", value: "2" },
  ];
  test("matches by visible text, ignoring spaces", () => assert.equal(T.resolveOptionValue(options, "Alpha"), "1"));
  test("matches by value", () => assert.equal(T.resolveOptionValue(options, "2"), "2"));
  test("falls back to the text itself", () => assert.equal(T.resolveOptionValue(options, "Gamma"), "Gamma"));
  test("works with no options", () => assert.equal(T.resolveOptionValue([], "x"), "x"));
});

describe("valueAfterLabel", () => {
  const pairs = [
    { text: "Name", next: "A" },
    { text: "Customer Number", next: "  0100 " },
  ];
  test("returns the trimmed value next to the label", () => assert.equal(T.valueAfterLabel(pairs, "Customer Number"), "0100"));
  test("missing label or missing value gives empty", () => {
    assert.equal(T.valueAfterLabel(pairs, "Nope"), "");
    assert.equal(T.valueAfterLabel([{ text: "X", next: null }], "X"), "");
  });
});

describe("pickAdminNote", () => {
  test("first note containing the marker, trimmed", () => {
    assert.equal(T.pickAdminNote(["hello", "  KEYWORD one ", "KEYWORD two"], "KEYWORD", "fb"), "KEYWORD one");
  });
  test("fallback when nothing matches or there are no notes", () => {
    assert.equal(T.pickAdminNote(["hello"], "KEYWORD", "fb"), "fb");
    assert.equal(T.pickAdminNote([], "KEYWORD", "fb"), "fb");
    assert.equal(T.pickAdminNote(undefined, "KEYWORD", "fb"), "fb");
  });
});

describe("shouldFillNote", () => {
  test("empty editors are filled", () => {
    for (const html of ["", "  ", "<br>", null, undefined]) assert.equal(T.shouldFillNote(html, "K"), true, String(html));
  });
  test("an editor that already has the keyword is left alone", () => assert.equal(T.shouldFillNote("<div>K x</div>", "K"), false));
  test("an editor with other text is filled", () => assert.equal(T.shouldFillNote("<div>other</div>", "K"), true));
});

describe("buildNoteHtml", () => {
  test("wraps the note in a div", () => assert.equal(T.buildNoteHtml("hi"), "<div>hi</div>"));
  test("never lets markup through (HTML injection regression)", () => {
    const html = T.buildNoteHtml(`<img src=x onerror=alert(1)><script>x()</script>`);
    assert.ok(!/<img|<script/i.test(html));
    assert.ok(html.startsWith("<div>") && html.endsWith("</div>"));
  });
});

describe("isTransferComplete", () => {
  const data = { phoneNum: "0100", orderID: "55" };
  test("true only when both fields hold the values", () => {
    assert.equal(T.isTransferComplete({ phone: "0100", order: "55" }, data), true);
    assert.equal(T.isTransferComplete({ phone: "", order: "55" }, data), false);
    assert.equal(T.isTransferComplete({ phone: "0100", order: "" }, data), false);
  });
});
