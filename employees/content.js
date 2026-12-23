// Floating "staff status" widget for the orders page.
// Pure logic (column detection, name matching, sorting) lives in
// lib/employee-status.js (global `OTIStatus`), which is loaded first.
(function () {
  // The orders table is read by header text first, then by fixed position.
  const ORDERS_TABLE = {
    orderHeader: 'Order No',
    adminHeader: 'Assigned Admin',
    orderFallback: 0, // first column
    adminFallback: 6, // seventh column
  };

  const WIDGET_ID = 'oti-floating-widget-container';

  function scrapeOrdersFromPage() {
    const table = document.querySelector('table');
    if (!table) return [];

    const headerTexts = Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent);
    const rows = Array.from(table.querySelectorAll('tbody tr')).map((tr) =>
      Array.from(tr.querySelectorAll('td')).map((td) => td.textContent)
    );
    return OTIStatus.parseOrdersTable(headerTexts, rows, ORDERS_TABLE);
  }

  // The popup asks this page for its orders.
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === 'getOrdersData') {
        sendResponse({ orders: scrapeOrdersFromPage() });
      }
    });
  }

  if (document.getElementById(WIDGET_ID)) return;

  const container = document.createElement('div');
  container.id = WIDGET_ID;

  const button = document.createElement('button');
  button.id = 'oti-floating-btn';
  button.innerHTML = '👥 الموظفين';
  button.title = 'اسحبني لأي مكان';

  const modal = document.createElement('div');
  modal.id = 'oti-floating-modal';
  modal.style.display = 'none';

  modal.innerHTML = `
    <div class="oti-modal-header">
      <span id="oti-modal-title">حالات الموظفين المتواجدين</span>
      <button id="oti-modal-close">&times;</button>
    </div>
    <div class="oti-modal-actions">
      <button id="oti-manage-btn">إدارة أسماء الموظفين</button>
      <div id="oti-count-card" class="oti-count-card">
        <div class="oti-count-item in"><span class="oti-count-label">in</span><span class="oti-count-sep">:</span><span id="oti-count-in" class="oti-count-num">0</span></div>
        <div class="oti-count-item out"><span class="oti-count-label">out</span><span class="oti-count-sep">:</span><span id="oti-count-out" class="oti-count-num">0</span></div>
      </div>
    </div>

    <div id="oti-status-view">
      <div id="oti-modal-list" class="oti-modal-list"></div>
    </div>

    <div id="oti-manage-view" class="oti-manage-view" style="display: none;">
      <div class="oti-add-row">
        <input type="text" id="oti-new-emp-input" placeholder="اسم الموظف...">
        <button id="oti-add-emp-btn">إضافة</button>
      </div>
      <div id="oti-manage-list" class="oti-manage-list"></div>
    </div>
  `;

  container.appendChild(button);
  container.appendChild(modal);
  document.body.appendChild(container);

  let isManageMode = false;

  // ====================================================
  // Drag & drop of the button
  // ====================================================
  const DRAG_THRESHOLD = 5; // px of movement before a press counts as a drag
  const EDGE_MARGIN = 8;    // keep this far from the screen edges
  const MODAL_EST_HEIGHT = 380;

  let dragging = false;
  let moved = false;
  let suppressClick = false;
  let startX = 0, startY = 0, startLeft = 0, startTop = 0;

  // Keeps the button inside the window.
  function clampPos(left, top) {
    const maxLeft = window.innerWidth - container.offsetWidth - EDGE_MARGIN;
    const maxTop = window.innerHeight - container.offsetHeight - EDGE_MARGIN;
    return {
      left: Math.min(Math.max(EDGE_MARGIN, left), Math.max(EDGE_MARGIN, maxLeft)),
      top: Math.min(Math.max(EDGE_MARGIN, top), Math.max(EDGE_MARGIN, maxTop)),
    };
  }

  function applyPos(left, top) {
    const p = clampPos(left, top);
    container.style.left = p.left + 'px';
    container.style.top = p.top + 'px';
    container.style.bottom = 'auto';
    container.style.right = 'auto';
  }

  // Opens the list above/below and left/right of the button, depending on free space.
  function positionModal() {
    const rect = container.getBoundingClientRect();
    const modalW = modal.offsetWidth || 300;
    const modalH = Math.max(modal.offsetHeight, MODAL_EST_HEIGHT);

    const spaceAbove = rect.top;
    const spaceBelow = window.innerHeight - rect.bottom;
    if (spaceAbove >= modalH + 10 || spaceAbove >= spaceBelow) {
      modal.style.top = 'auto';
      modal.style.bottom = '60px';
    } else {
      modal.style.bottom = 'auto';
      modal.style.top = '60px';
    }

    if (rect.left + modalW > window.innerWidth - EDGE_MARGIN) {
      modal.style.left = 'auto';
      modal.style.right = '0';
    } else {
      modal.style.right = 'auto';
      modal.style.left = '0';
    }
  }

  function savePos() {
    if (typeof chrome === 'undefined' || !chrome.storage) return;
    const rect = container.getBoundingClientRect();
    chrome.storage.local.set({ widgetPos: { left: rect.left, top: rect.top } });
  }

  function restorePos() {
    if (typeof chrome === 'undefined' || !chrome.storage) return;
    chrome.storage.local.get(['widgetPos'], (data) => {
      if (data && data.widgetPos) applyPos(data.widgetPos.left, data.widgetPos.top);
    });
  }

  button.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return; // left button only
    dragging = true;
    moved = false;
    const rect = container.getBoundingClientRect();
    startX = e.clientX;
    startY = e.clientY;
    startLeft = rect.left;
    startTop = rect.top;
    button.setPointerCapture(e.pointerId);
  });

  button.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;

    if (!moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      moved = true;
      container.classList.add('oti-dragging');
    }

    applyPos(startLeft + dx, startTop + dy);
    e.preventDefault();
  });

  function endDrag(e) {
    if (!dragging) return;
    dragging = false;
    try { button.releasePointerCapture(e.pointerId); } catch (_) {}
    container.classList.remove('oti-dragging');

    if (moved) {
      // A click event follows pointerup; swallow it so the list doesn't open after a drag.
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 0);
      savePos();
      if (modal.style.display !== 'none') positionModal();
    }
  }

  button.addEventListener('pointerup', endDrag);
  button.addEventListener('pointercancel', endDrag);

  window.addEventListener('resize', () => {
    if (container.style.top) {
      const rect = container.getBoundingClientRect();
      applyPos(rect.left, rect.top);
    }
    if (modal.style.display !== 'none') positionModal();
  });

  restorePos();

  // ====================================================
  // Open / close, manage view
  // ====================================================
  button.addEventListener('click', () => {
    if (suppressClick) return;
    if (modal.style.display === 'none') {
      renderWidgetData();
      modal.style.display = 'block';
      positionModal();
    } else {
      modal.style.display = 'none';
    }
  });

  document.getElementById('oti-modal-close').addEventListener('click', () => {
    modal.style.display = 'none';
  });

  const manageBtn = document.getElementById('oti-manage-btn');
  const statusView = document.getElementById('oti-status-view');
  const manageView = document.getElementById('oti-manage-view');
  const titleEl = document.getElementById('oti-modal-title');

  manageBtn.addEventListener('click', () => {
    isManageMode = !isManageMode;
    if (isManageMode) {
      statusView.style.display = 'none';
      manageView.style.display = 'block';
      manageBtn.textContent = '🔙 العودة للبطاقات';
      titleEl.textContent = 'إدارة أسماء الموظفين';
      renderManageList();
    } else {
      statusView.style.display = 'block';
      manageView.style.display = 'none';
      manageBtn.textContent = 'إدارة أسماء الموظفين';
      titleEl.textContent = 'حالات الموظفين المتواجدين';
      renderWidgetData();
    }
  });

  document.getElementById('oti-add-emp-btn').addEventListener('click', () => {
    const input = document.getElementById('oti-new-emp-input');
    const name = input.value.trim();
    if (!name) return;

    chrome.storage.local.get(['employees'], (data) => {
      const employees = data.employees || [];
      employees.push({ id: Date.now().toString(), name });
      chrome.storage.local.set({ employees }, () => {
        input.value = '';
        renderManageList();
      });
    });
  });

  function renderManageList() {
    chrome.storage.local.get(['employees'], (data) => {
      const employees = data.employees || [];
      const listEl = document.getElementById('oti-manage-list');
      listEl.innerHTML = '';

      employees.forEach((emp, index) => {
        const row = document.createElement('div');
        row.className = 'oti-manage-row';

        const nameSpan = document.createElement('span');
        nameSpan.textContent = emp.name;

        const delBtn = document.createElement('button');
        delBtn.className = 'oti-delete-btn';
        delBtn.textContent = 'حذف';
        delBtn.onclick = () => {
          employees.splice(index, 1);
          chrome.storage.local.set({ employees }, () => renderManageList());
        };

        row.appendChild(nameSpan);
        row.appendChild(delBtn);
        listEl.appendChild(row);
      });
    });
  }

  function renderWidgetData() {
    const pageOrders = scrapeOrdersFromPage();

    chrome.storage.local.get(['employees'], (data) => {
      const employees = data.employees;
      if (employees && employees.length > 0) return buildUI(employees, pageOrders);

      // First run: seed the list from the bundled sample file.
      fetch(chrome.runtime.getURL('employees/employees.json'))
        .then((res) => res.json())
        .then((initial) => {
          chrome.storage.local.set({ employees: initial });
          buildUI(initial, pageOrders);
        })
        .catch(() => buildUI([], pageOrders));
    });
  }

  function updateCounts(inCount, outCount) {
    const inEl = document.getElementById('oti-count-in');
    const outEl = document.getElementById('oti-count-out');
    if (inEl) inEl.textContent = inCount;
    if (outEl) outEl.textContent = outCount;
  }

  function buildUI(employees, pageOrders) {
    const listEl = document.getElementById('oti-modal-list');
    if (!listEl) return;
    listEl.innerHTML = '';

    if (!employees || employees.length === 0) {
      updateCounts(0, 0);
      const empty = document.createElement('div');
      empty.className = 'oti-empty';
      empty.textContent = 'لا يوجد موظفين مسجلين';
      listEl.appendChild(empty);
      return;
    }

    const { items, inCount, outCount } = OTIStatus.buildStatusList(employees, pageOrders);
    updateCounts(inCount, outCount);

    items.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'employee-item';

      const nameSpan = document.createElement('span');
      nameSpan.textContent = item.emp.name;

      const statusSpan = document.createElement('span');
      if (item.orderNo) {
        statusSpan.className = 'status order';
        statusSpan.textContent = `طلب #${item.orderNo}`;
      } else {
        statusSpan.className = 'status out';
        statusSpan.textContent = 'OUT';
      }

      row.appendChild(nameSpan);
      row.appendChild(statusSpan);
      listEl.appendChild(row);
    });
  }
})();
