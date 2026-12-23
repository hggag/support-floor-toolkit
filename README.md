# Support Floor Toolkit

[![tests](https://github.com/hggag/support-floor-toolkit/actions/workflows/test.yml/badge.svg)](https://github.com/hggag/support-floor-toolkit/actions/workflows/test.yml)

A Chrome extension (Manifest V3) for a customer-support floor that handles orders in one web dashboard and logs tickets in a separate helpdesk. It combines two small tools, one for each role:

1. **Floor view (for team leads).** A draggable widget on the orders list shows which team members currently have an order assigned and who doesn't ("in" / "out"), with a popup showing the same view. The staff list is managed from the extension's options page.
2. **Order → ticket transfer (for agents).** A floating menu on the order page copies the order number, customer phone, store and the relevant admin note into a new helpdesk ticket, using the ticket template chosen with one click.

> **About this repository.** This is a sanitized portfolio version of a tool I built for an internal workflow. All company-specific values (domains, template ids, field ids, branch list, staff names) were replaced with placeholders, so it does nothing until you fill in `APP_CONFIG`. The interface text is Arabic because the original users are Arabic-speaking.

## How it works

```
Orders dashboard                          Helpdesk (new ticket page)
────────────────                          ──────────────────────────
click "Cancel order"  ──► chrome.storage ──► form is filled:
(reads order no., phone,                      phone, order no., note,
 store, admin note)                           store dropdown, defaults
                      └─► opens the new-ticket URL with the template id
```

* The helpdesk form is rendered late and may re-render, so the script retries once a second (max. 30 times) until the fields hold the values, then stops and clears the stored data.
* Dropdowns are Select2 widgets: the script sets the hidden `<select>`/`<input>` value **and** the visible text.
* The admin note comes from a web page, so it is HTML-escaped before it is put into the rich-text editor.

## Project layout

```
manifest.json
lib/
  ticket-logic.js        pure logic of the transfer (no DOM)
  employee-status.js     pure logic of the staff widget (no DOM)
ticket/content.js        APP_CONFIG + dashboard menu + ticket-form filler
employees/               widget, popup, options page, sample staff list
test/                    unit tests, wiring tests, repository checks
```

Logic that can be tested without a browser lives in `lib/`; the content scripts only connect it to the page.

## Configuration

All site-specific values are in `APP_CONFIG` at the top of `ticket/content.js`:

| Key | What to put there |
| --- | --- |
| `dashboardDomain`, `helpdeskDomain` | hosts of the two systems (also in `manifest.json`) |
| `newTicketPath`, `templateParam` | path of the new-ticket page and the query parameter that selects a template |
| `ticketButtons` | one entry per ticket template: `label`, `className`, `templateId` |
| `dashboard.*` | selectors / labels used to read the order page, and the keyword that identifies the admin note to copy |
| `storeMapping` | dashboard store name → label in the ticket form's store dropdown |
| `ticketForm.fieldIds` | ids of the form fields; `defaultSelections` are the values chosen automatically |

The orders table columns are found by header text (`ORDERS_TABLE` in `employees/content.js`), with fixed positions as a fallback. After changing the hosts, update `manifest.json` too — a test fails if they disagree.

## Install (development)

1. Fill in `APP_CONFIG` and `manifest.json`.
2. Open `chrome://extensions`, enable *Developer mode*, choose *Load unpacked* and select this folder.

## Tests

No dependencies — just Node 18+:

```bash
npm test
```

* `ticket-logic` and `employee-status`: unit tests for every pure function, including edge cases (unknown store names, prototype keys such as `constructor`, empty names, missing columns).
* `wiring-*`: the real content scripts run inside Node's `vm` with a small fake browser (`test/helpers/fake-dom.js`) to check what they actually do — which URL a button opens, what gets stored, what the form ends up containing, that the retry loop stops, that nothing runs on other hosts.
* `repo-hygiene`: the manifest and `APP_CONFIG` agree, only `https` placeholder hosts are requested, and no e-mail addresses or real URLs slipped in. Set `FORBIDDEN_TERMS=term1,term2 npm test` locally to also scan for words that must never appear in the repository.

CI runs the same command on every push (`.github/workflows/test.yml`).

## Notes on the sanitizing work

While preparing this version I fixed a few weaknesses of the original:

* the admin note was inserted into the editor as raw HTML → now escaped;
* store lookup could match JavaScript object keys such as `constructor` → now an own-property, case-insensitive lookup;
* an employee with an empty name matched every admin → empty names never match;
* matching logic was duplicated in the widget and the popup → one shared module;
* inline styles and hard-coded ids/strings moved to CSS classes and a config block;
* only the sample data file is web-accessible (the options page no longer is).

## Author

Mohamed Hagag — front-end developer (JavaScript, React). I used AI assistance for part of the refactoring and test writing; I reviewed and run the result myself.

## License

MIT
