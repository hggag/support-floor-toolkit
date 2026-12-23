const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const S = require("../lib/employee-status");

const CFG = { orderHeader: "Order No", adminHeader: "Assigned Admin", orderFallback: 0, adminFallback: 6 };

describe("pickColumns", () => {
  test("finds columns by header text, wherever they are", () => {
    assert.deepEqual(S.pickColumns(["Id", "Assigned Admin", "x", "Order No"], CFG), { orderCol: 3, adminCol: 1 });
  });
  test("headers may contain extra text / spaces", () => {
    assert.deepEqual(S.pickColumns(["  Order No ↑", "Assigned Admin (filter)"], CFG), { orderCol: 0, adminCol: 1 });
  });
  test("falls back to fixed positions when a header is missing", () => {
    assert.deepEqual(S.pickColumns(["a", "b"], CFG), { orderCol: 0, adminCol: 6 });
    assert.deepEqual(S.pickColumns([], CFG), { orderCol: 0, adminCol: 6 });
  });
  test("each column falls back independently", () => {
    assert.deepEqual(S.pickColumns(["a", "Order No"], CFG), { orderCol: 1, adminCol: 6 });
  });
});

describe("parseOrdersTable", () => {
  const headers = ["Order No", "x", "Assigned Admin"];
  test("reads order numbers and admins, trimmed", () => {
    const rows = [[" 101 ", "-", " Sam "], ["102", "-", "Lee"]];
    assert.deepEqual(S.parseOrdersTable(headers, rows, CFG), [
      { orderNo: "101", adminName: "Sam" },
      { orderNo: "102", adminName: "Lee" },
    ]);
  });
  test("skips rows without an order number, without an admin, or too short", () => {
    const rows = [["", "-", "Sam"], ["103", "-", "  "], ["104"], ["105", "-", "Kim"]];
    assert.deepEqual(S.parseOrdersTable(headers, rows, CFG), [{ orderNo: "105", adminName: "Kim" }]);
  });
  test("no rows -> no orders", () => assert.deepEqual(S.parseOrdersTable(headers, [], CFG), []));
});

describe("namesMatch", () => {
  test("ignores case and spaces", () => assert.equal(S.namesMatch(" SAM ", "sam"), true));
  test("one name may contain the other (first name vs full name)", () => {
    assert.equal(S.namesMatch("Sam Lee", "Sam"), true);
    assert.equal(S.namesMatch("Sam", "Sam Lee"), true);
  });
  test("different names do not match", () => assert.equal(S.namesMatch("Sam", "Kim"), false));
  test("an empty name matches nobody (regression: it used to match everybody)", () => {
    assert.equal(S.namesMatch("Sam", ""), false);
    assert.equal(S.namesMatch("", "Sam"), false);
    assert.equal(S.namesMatch("  ", "Sam"), false);
    assert.equal(S.namesMatch(null, undefined), false);
  });
});

describe("buildStatusList", () => {
  const employees = [
    { id: "1", name: "Sample A" },
    { id: "2", name: "Sample B" },
    { id: "3", name: "Sample C" },
    { id: "4", name: "Sample D" },
  ];
  const orders = [
    { orderNo: "9", adminName: "sample c" },
    { orderNo: "7", adminName: "Sample A (supervisor)" },
  ];

  test("assigns orders, counts in/out", () => {
    const r = S.buildStatusList(employees, orders);
    assert.equal(r.inCount, 2);
    assert.equal(r.outCount, 2);
    assert.equal(r.items.find((i) => i.emp.id === "1").orderNo, "7");
    assert.equal(r.items.find((i) => i.emp.id === "3").orderNo, "9");
    assert.equal(r.items.find((i) => i.emp.id === "2").orderNo, null);
  });
  test("employees on an order come first, the rest keep their order", () => {
    const ids = S.buildStatusList(employees, orders).items.map((i) => i.emp.id);
    assert.deepEqual(ids, ["1", "3", "2", "4"]);
  });
  test("when someone has several orders, the first one is shown", () => {
    const r = S.buildStatusList([{ id: "1", name: "Sam" }], [
      { orderNo: "1", adminName: "Sam" },
      { orderNo: "2", adminName: "Sam" },
    ]);
    assert.equal(r.items[0].orderNo, "1");
  });
  test("an employee with an empty name is never 'in'", () => {
    const r = S.buildStatusList([{ id: "x", name: "" }], orders);
    assert.equal(r.inCount, 0);
    assert.equal(r.outCount, 1);
  });
  test("no employees / no orders", () => {
    assert.deepEqual(S.buildStatusList([], orders), { items: [], inCount: 0, outCount: 0 });
    const r = S.buildStatusList(employees, []);
    assert.equal(r.inCount, 0);
    assert.equal(r.outCount, 4);
    assert.deepEqual(S.buildStatusList(undefined, undefined), { items: [], inCount: 0, outCount: 0 });
  });
  test("invariant: in + out == number of employees; input is not modified", () => {
    const copy = JSON.stringify(employees);
    const r = S.buildStatusList(employees, orders);
    assert.equal(r.inCount + r.outCount, employees.length);
    assert.equal(JSON.stringify(employees), copy);
  });
});
