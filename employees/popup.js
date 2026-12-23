// Popup: shows who is currently on an order, using the same logic as the
// on-page widget (lib/employee-status.js, loaded by popup.html).

document.addEventListener('DOMContentLoaded', () => {
  const manageBtn = document.getElementById('manageEmployeesBtn');
  if (manageBtn) {
    manageBtn.addEventListener('click', () => {
      if (chrome.runtime && chrome.runtime.openOptionsPage) {
        chrome.runtime.openOptionsPage();
      }
    });
  }

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (!tabs[0]) return loadAndRender([]);
    chrome.tabs.sendMessage(tabs[0].id, { action: 'getOrdersData' }, (response) => {
      // If the active tab isn't the orders page there is no listener:
      // reading lastError avoids an "Unchecked runtime.lastError" warning.
      void chrome.runtime.lastError;
      loadAndRender(response && response.orders ? response.orders : []);
    });
  });
});

function loadAndRender(pageOrders) {
  chrome.storage.local.get(['employees'], (data) => {
    const employees = data.employees;
    if (employees && employees.length > 0) return renderUI(employees, pageOrders);

    // First run: seed the list from the bundled sample file.
    fetch(chrome.runtime.getURL('employees/employees.json'))
      .then((res) => res.json())
      .then((initial) => {
        chrome.storage.local.set({ employees: initial });
        renderUI(initial, pageOrders);
      })
      .catch(() => renderUI([], pageOrders));
  });
}

function renderUI(employees, pageOrders) {
  const container = document.getElementById('activeEmployeesList');
  if (!container) return;
  container.innerHTML = '';

  if (!employees || employees.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText = 'text-align:center; color:#888; padding:10px;';
    empty.textContent = 'لا يوجد موظفين مسجلين';
    container.appendChild(empty);
    return;
  }

  const { items } = OTIStatus.buildStatusList(employees, pageOrders);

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
    container.appendChild(row);
  });
}
