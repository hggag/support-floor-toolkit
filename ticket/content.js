/**
 * Order → ticket transfer.
 *
 * Runs on two sites (see manifest.json):
 *  1. the orders dashboard: adds a floating menu; clicking a button copies the
 *     order's data into chrome.storage and opens a new-ticket form in the
 *     helpdesk, using a template chosen by the button;
 *  2. the helpdesk's new-ticket page: reads that data and fills the form.
 *
 * Everything that is specific to a company/site is in APP_CONFIG below.
 * The pure logic lives in lib/ticket-logic.js (global `OTITicket`).
 */
(function () {
  // ------------------------------------------------------------------
  // CONFIG — replace the placeholders with the values of your own systems.
  // Keep the hosts in sync with manifest.json (a test checks this).
  // ------------------------------------------------------------------
  const APP_CONFIG = {
    dashboardDomain: "dashboard.yourcompany.example.com",
    helpdeskDomain: "helpdesk.yourcompany.example.com",
    newTicketPath: "/app/YOUR_PORTAL/ui/requests/add",
    templateParam: "reqTemplate",
    storageKey: "ticketTransfer",

    // One button per ticket template. Add / remove entries freely.
    ticketButtons: [
      { label: "Cancel order ❌", className: "oti-btn-cancel", templateId: "YOUR_TEMPLATE_ID_CANCEL" },
      { label: "Escalation ticket 🚀", className: "oti-btn-escalate", templateId: "YOUR_TEMPLATE_ID_ESCALATE" },
    ],

    // Where the data is on the dashboard's order page.
    dashboard: {
      orderIdSelector: ".col-3 p.font-weight-bold",
      labelParagraphSelector: "p",
      phoneLabel: "Customer Number", // the value is in the element right after the label
      storeLabel: "Store",
      noteSelectors: ".admin-note p, #notes-accordion p, .card-body p",
      noteMarker: "KEYWORD", // the admin note that contains this text is copied
      noteFallback: "KEYWORD //", // used when no note contains the marker
    },

    // Dashboard store name -> label in the ticket form's store dropdown.
    storeMapping: {
      "Branch One": "Branch One - label in ticket form",
      "Branch Two": "Branch Two - label in ticket form",
      "Branch Three": "Branch Three - label in ticket form",
      "Branch Four": "Branch Four - label in ticket form",
      "Branch Five": "Branch Five - label in ticket form",
    },

    // The helpdesk's new-ticket form.
    ticketForm: {
      editorFrameSelector: "iframe.editor-frame", // rich-text editor (an iframe)
      noteKeyword: "KEYWORD", // don't overwrite an editor that already contains this
      fieldIds: {
        store: "udf_store_field", // Select2 dropdown
        phone: "udf_phone_field", // text
        order: "udf_order_field", // text
        reason: "udf_reason_field", // Select2 dropdown
        resolution: "udf_resolution_field", // Select2 dropdown
      },
      defaultSelections: {
        reason: "Default reason shown in the dropdown",
        resolution: "N/A",
      },
      fillIntervalMs: 1000,
      maxAttempts: 30,
      clearStorageDelayMs: 1500,
    },
  };

  const host = window.location.host;
  if (host === APP_CONFIG.dashboardDomain) initDashboard();
  else if (host === APP_CONFIG.helpdeskDomain) initTicketForm();

  // ------------------------------------------------------------------
  // Helpers for filling form fields
  // ------------------------------------------------------------------
  function fireEvents(el, types) {
    types.forEach((type) => el.dispatchEvent(new Event(type, { bubbles: true })));
  }

  // Sets a text field, only when the value really differs (avoids event storms).
  function setAndTriggerValue(id, value) {
    const el = document.getElementById(id);
    if (el && el.value !== value) {
      el.value = value;
      fireEvents(el, ["input", "change", "blur"]);
    }
  }

  // Sets a Select2 dropdown: the hidden input/select holds the value,
  // the "s2id_<id>" container shows the text to the user.
  function forceSelectOption(id, text) {
    const hidden = document.getElementById(id);
    if (!hidden) return false;

    let valueToSet = text;
    if (hidden.tagName === "SELECT") {
      valueToSet = OTITicket.resolveOptionValue(
        Array.from(hidden.options).map((o) => ({ text: o.text, value: o.value })),
        text
      );
    }

    if (hidden.value !== valueToSet) {
      hidden.value = valueToSet;
      fireEvents(hidden, ["change", "input", "blur"]);
    }

    const container = document.getElementById("s2id_" + id);
    if (container) {
      const chosen = container.querySelector(".select2-chosen");
      if (chosen && chosen.innerText !== text) chosen.innerText = text;
    }
    return true;
  }

  // ------------------------------------------------------------------
  // 1. Dashboard side
  // ------------------------------------------------------------------
  function initDashboard() {
    const cfg = APP_CONFIG.dashboard;

    const style = document.createElement("style");
    style.innerHTML = `
      .oti-menu-container {
        position: fixed; bottom: 30px; right: 30px; z-index: 10000;
        display: flex; flex-direction: column-reverse; align-items: flex-end; gap: 12px;
        font-family: system-ui, -apple-system, sans-serif;
      }
      .oti-main-btn {
        width: 54px; height: 54px; padding: 0; background: #2e7d32; color: white;
        border: none; border-radius: 50%; cursor: grab;
        box-shadow: 0 4px 15px rgba(0, 0, 0, 0.2);
        display: flex; align-items: center; justify-content: center; overflow: hidden;
        transition: background 0.25s, transform 0.25s, width 0.4s cubic-bezier(0.175, 0.885, 0.320, 1.275), border-radius 0.4s;
      }
      .oti-main-btn:hover { background: #1b5e20; }
      .oti-main-btn:active { cursor: grabbing; }
      .oti-main-btn .btn-icon { font-size: 20px; display: inline-block; flex-shrink: 0; }
      .oti-main-btn .btn-text {
        max-width: 0; opacity: 0; white-space: nowrap; display: inline-block;
        font-weight: bold; font-size: 14px;
        transition: max-width 0.4s cubic-bezier(0.175, 0.885, 0.320, 1.275), opacity 0.3s ease;
      }
      .oti-main-btn.open {
        width: 185px; border-radius: 50px; padding: 0 16px;
        justify-content: flex-start; gap: 8px;
      }
      .oti-main-btn.open .btn-text { max-width: 130px; opacity: 1; }
      .oti-options-wrapper {
        display: flex; flex-direction: column-reverse; gap: 8px;
        opacity: 0; visibility: hidden; transform: translateY(30px) scale(0.8);
        transition: opacity 0.4s cubic-bezier(0.175, 0.885, 0.320, 1.275),
                    transform 0.4s cubic-bezier(0.175, 0.885, 0.320, 1.275), visibility 0.4s;
      }
      .oti-options-wrapper.open { opacity: 1; visibility: visible; transform: translateY(0) scale(1); }
      .oti-sub-btn {
        padding: 12px 22px; color: white; border: none; border-radius: 50px; cursor: pointer;
        font-weight: bold; font-size: 14px; box-shadow: 0 4px 10px rgba(0, 0, 0, 0.15);
        white-space: nowrap; transition: all 0.2s ease; text-align: center; min-width: 140px;
        background: #546e7a;
      }
      .oti-sub-btn:hover { transform: scale(1.03); filter: brightness(1.1); }
      .oti-sub-btn:active { transform: scale(0.95); }
      .oti-btn-cancel { background: #c62828; }
      .oti-btn-escalate { background: #1565c0; }
    `;
    document.head.appendChild(style);

    // Reads the order's data from the page.
    function extractDashboardData() {
      const orderEl = document.querySelector(cfg.orderIdSelector);
      const orderID = orderEl ? orderEl.innerText.trim() : "";

      const labels = Array.from(document.querySelectorAll(cfg.labelParagraphSelector));
      const valueNextTo = (text) => {
        const label = labels.find((p) => p.innerText.includes(text));
        const next = label && label.nextElementSibling;
        return next ? next.innerText.trim() : "";
      };

      const notes = Array.from(document.querySelectorAll(cfg.noteSelectors)).map((p) => p.innerText);

      return {
        orderID,
        phoneNum: valueNextTo(cfg.phoneLabel),
        dashboardStoreName: valueNextTo(cfg.storeLabel),
        extractedNote: OTITicket.pickAdminNote(notes, cfg.noteMarker, cfg.noteFallback),
      };
    }

    const menuContainer = document.createElement("div");
    menuContainer.className = "oti-menu-container";

    const mainBtn = document.createElement("button");
    mainBtn.className = "oti-main-btn";
    mainBtn.innerHTML = '<span class="btn-icon">🎫</span><span class="btn-text">Create a Ticket</span>';

    const optionsWrapper = document.createElement("div");
    optionsWrapper.className = "oti-options-wrapper";

    // Buttons are appended in reverse because the wrapper is column-reverse:
    // the first configured button ends up on top.
    APP_CONFIG.ticketButtons
      .slice()
      .reverse()
      .forEach((def) => {
        const btn = document.createElement("button");
        btn.className = "oti-sub-btn " + (def.className || "");
        btn.textContent = def.label;
        btn.addEventListener("click", () => openTicket(def.templateId));
        optionsWrapper.appendChild(btn);
      });

    menuContainer.appendChild(mainBtn);
    menuContainer.appendChild(optionsWrapper);
    document.body.appendChild(menuContainer);

    function openTicket(templateId) {
      const data = extractDashboardData();
      chrome.storage.local.set({ [APP_CONFIG.storageKey]: data }, () => {
        const url =
          "https://" + APP_CONFIG.helpdeskDomain + APP_CONFIG.newTicketPath +
          "?" + APP_CONFIG.templateParam + "=" + encodeURIComponent(templateId);
        window.open(url, "_blank");
      });
    }

    // Drag the menu around; a drag must not toggle it.
    let isDragging = false;
    let startX = 0, startY = 0, currentLeft = 0, currentTop = 0;

    mainBtn.addEventListener("mousedown", (e) => {
      isDragging = false;
      startX = e.clientX;
      startY = e.clientY;

      const rect = menuContainer.getBoundingClientRect();
      currentLeft = rect.left;
      currentTop = rect.top;

      const onMouseMove = (moveEvent) => {
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        if (Math.abs(dx) > 5 || Math.abs(dy) > 5) isDragging = true;

        menuContainer.style.bottom = "auto";
        menuContainer.style.right = "auto";
        menuContainer.style.left = currentLeft + dx + "px";
        menuContainer.style.top = currentTop + dy + "px";
      };

      const onMouseUp = () => {
        document.removeEventListener("mousemove", onMouseMove);
        document.removeEventListener("mouseup", onMouseUp);
      };

      document.addEventListener("mousemove", onMouseMove);
      document.addEventListener("mouseup", onMouseUp);
    });

    mainBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (isDragging) {
        e.preventDefault();
        return;
      }
      mainBtn.classList.toggle("open");
      optionsWrapper.classList.toggle("open");
    });

    document.addEventListener("click", () => {
      mainBtn.classList.remove("open");
      optionsWrapper.classList.remove("open");
    });
  }

  // ------------------------------------------------------------------
  // 2. Helpdesk side: fill the new-ticket form
  // ------------------------------------------------------------------
  function initTicketForm() {
    const form = APP_CONFIG.ticketForm;
    const ids = form.fieldIds;

    chrome.storage.local.get(APP_CONFIG.storageKey, (stored) => {
      const data = stored && stored[APP_CONFIG.storageKey];
      if (!data) return;

      let attempts = 0;
      // The form is rendered late and may re-render, so we retry until the
      // values have settled (or give up after maxAttempts).
      const interval = setInterval(() => {
        attempts++;

        const phoneField = document.getElementById(ids.phone);
        const orderField = document.getElementById(ids.order);
        const iframe = document.querySelector(form.editorFrameSelector);
        const body = iframe && iframe.contentDocument ? iframe.contentDocument.body : null;

        if (phoneField && orderField && body) {
          // 1. plain text fields
          setAndTriggerValue(ids.phone, data.phoneNum);
          setAndTriggerValue(ids.order, data.orderID);

          // 2. rich-text editor (the note is page text, so it is escaped)
          if (OTITicket.shouldFillNote(body.innerHTML, form.noteKeyword)) {
            body.focus();
            body.innerHTML = OTITicket.buildNoteHtml(data.extractedNote);
            fireEvents(body, ["input", "change", "keyup"]);
          }

          // 3. Select2 dropdowns
          const storeLabel = OTITicket.findStoreLabel(APP_CONFIG.storeMapping, data.dashboardStoreName);
          if (storeLabel) forceSelectOption(ids.store, storeLabel);
          forceSelectOption(ids.reason, form.defaultSelections.reason);
          forceSelectOption(ids.resolution, form.defaultSelections.resolution);

          // 4. done? Stop the loop right away so it can't fight the Submit button.
          if (OTITicket.isTransferComplete({ phone: phoneField.value, order: orderField.value }, data)) {
            clearInterval(interval);
            // Clear the stored data a moment later, in case the page re-renders once more.
            setTimeout(() => chrome.storage.local.remove(APP_CONFIG.storageKey), form.clearStorageDelayMs);
          }
        }

        if (attempts > form.maxAttempts) clearInterval(interval);
      }, form.fillIntervalMs);
    });
  }
})();
