document.addEventListener('DOMContentLoaded', () => {
  loadEmployees();
  document.getElementById('addBtn').addEventListener('click', addEmployee);
});

function loadEmployees() {
  chrome.storage.local.get(['employees'], (data) => {
    const employees = data.employees || [];
    const container = document.getElementById('employeesContainer');
    container.innerHTML = '';

    employees.forEach((emp, index) => {
      const li = document.createElement('li');
      li.className = 'emp-item';

      const span = document.createElement('span');
      span.textContent = emp.name;

      const delBtn = document.createElement('button');
      delBtn.className = 'btn-delete';
      delBtn.textContent = 'حذف';
      delBtn.onclick = () => deleteEmployee(index);

      li.appendChild(span);
      li.appendChild(delBtn);
      container.appendChild(li);
    });
  });
}

function addEmployee() {
  const input = document.getElementById('employeeNameInput');
  const name = input.value.trim();

  if (!name) return;

  chrome.storage.local.get(['employees'], (data) => {
    const employees = data.employees || [];
    const newEmp = {
      id: Date.now().toString(),
      name: name
    };
    employees.push(newEmp);

    chrome.storage.local.set({ employees: employees }, () => {
      input.value = '';
      loadEmployees();
    });
  });
}

function deleteEmployee(index) {
  chrome.storage.local.get(['employees'], (data) => {
    const employees = data.employees || [];
    employees.splice(index, 1);

    chrome.storage.local.set({ employees: employees }, () => {
      loadEmployees();
    });
  });
}
