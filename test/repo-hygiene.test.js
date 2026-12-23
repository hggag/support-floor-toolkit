const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const OWN_FILES = [
  "manifest.json",
  "package.json",
  "README.md",
  "lib/ticket-logic.js",
  "lib/employee-status.js",
  "ticket/content.js",
  "employees/content.js",
  "employees/content.css",
  "employees/popup.js",
  "employees/popup.html",
  "employees/options.js",
  "employees/options.html",
  "employees/employees.json",
];

describe("manifest.json", () => {
  const manifest = JSON.parse(read("manifest.json"));
  const groups = manifest.content_scripts;

  test("is Manifest V3", () => assert.equal(manifest.manifest_version, 3));

  test("every file it references exists", () => {
    const files = [
      ...groups.flatMap((g) => [...(g.js || []), ...(g.css || [])]),
      manifest.action.default_popup,
      manifest.options_page,
      ...manifest.web_accessible_resources.flatMap((w) => w.resources),
    ];
    for (const f of files) assert.ok(fs.existsSync(path.join(root, f)), `missing file: ${f}`);
  });

  test("libraries are loaded before the scripts that use them", () => {
    assert.deepEqual(groups[0].js, ["lib/ticket-logic.js", "ticket/content.js"]);
    assert.deepEqual(groups[1].js, ["lib/employee-status.js", "employees/content.js"]);
  });

  test("the popup loads the shared logic before popup.js", () => {
    const html = read("employees/popup.html");
    assert.ok(html.indexOf("../lib/employee-status.js") !== -1);
    assert.ok(html.indexOf("../lib/employee-status.js") < html.indexOf("popup.js"));
  });

  test("hosts in APP_CONFIG are covered by the manifest (regression: sample once disagreed)", () => {
    const code = read("ticket/content.js");
    const ticketPath = code.match(/newTicketPath:\s*"([^"]+)"/)[1];
    for (const key of ["dashboardDomain", "helpdeskDomain"]) {
      const domain = code.match(new RegExp(`${key}:\\s*"([^"]+)"`))[1];
      assert.ok(manifest.host_permissions.some((p) => p === `https://${domain}/*`), `host_permissions misses ${domain}`);
      assert.ok(groups[0].matches.some((p) => p.startsWith(`https://${domain}/`)), `content script misses ${domain}`);
    }
    const helpdesk = code.match(/helpdeskDomain:\s*"([^"]+)"/)[1];
    assert.ok(groups[0].matches.includes(`https://${helpdesk}${ticketPath}*`), "ticket page match must equal helpdesk + newTicketPath");
  });

  test("only https hosts are requested, and only placeholder domains", () => {
    const urls = [
      ...manifest.host_permissions,
      ...groups.flatMap((g) => g.matches),
      ...manifest.web_accessible_resources.flatMap((w) => w.matches),
    ];
    for (const u of urls) {
      assert.ok(u.startsWith("https://"), `not https: ${u}`);
      assert.match(u, /^https:\/\/[\w.-]+\.example\.com\//, `not a placeholder host: ${u}`);
    }
  });

  test("least privilege: only the sample data file is web-accessible", () => {
    assert.deepEqual(manifest.web_accessible_resources.flatMap((w) => w.resources), ["employees/employees.json"]);
  });

  test("the sample ticket buttons use placeholder template ids", () => {
    const code = read("ticket/content.js");
    for (const m of code.matchAll(/templateId:\s*"([^"]+)"/g)) assert.match(m[1], /^YOUR_TEMPLATE_ID_/);
  });
});

describe("sample data", () => {
  test("employees.json holds only obviously fictional names", () => {
    const list = JSON.parse(read("employees/employees.json"));
    assert.ok(list.length > 0);
    for (const e of list) assert.match(e.name, /^Sample Employee [A-Z]$/);
  });
});

describe("no internal data in the repository", () => {
  test("contains no real e-mail addresses", () => {
    const found = [];
    for (const file of OWN_FILES) {
      for (const m of read(file).matchAll(/[\w.+-]+@([\w-]+\.)+[a-z]{2,}/gi)) found.push(`${file}: ${m[0]}`);
    }
    const real = found.filter((e) => !/@([\w-]+\.)*example\.(com|org|net)|@users\.noreply\.github\.com/i.test(e));
    assert.deepEqual(real, []);
  });

  test("contains no URLs other than placeholders and well-known public sites", () => {
    const allowed = /(\.example\.com|github\.com|img\.shields\.io|nodejs\.org)$/i;
    const offenders = [];
    for (const file of OWN_FILES) {
      for (const m of read(file).matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) {
        if (!allowed.test(m[1])) offenders.push(`${file}: ${m[0]}`);
      }
    }
    assert.deepEqual(offenders, []);
  });

  test("contains none of the terms listed in FORBIDDEN_TERMS (optional, set locally)", (t) => {
    const terms = (process.env.FORBIDDEN_TERMS || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (terms.length === 0) return t.skip("set FORBIDDEN_TERMS=term1,term2 to enable");
    const hits = [];
    const all = [...OWN_FILES, "test/ticket-logic.test.js", "test/employee-status.test.js", "test/wiring-dashboard.test.js", "test/wiring-ticket-form.test.js", "test/wiring-employees.test.js", "test/wiring-popup.test.js"];
    for (const file of all) {
      const text = read(file).toLowerCase();
      for (const term of terms) if (text.includes(term.toLowerCase())) hits.push(`${file}: ${term}`);
    }
    assert.deepEqual(hits, []);
  });
});
