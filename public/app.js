const authView = document.getElementById('auth-view');
const appView = document.getElementById('app-view');
const userBar = document.getElementById('user-bar');
const userNameEl = document.getElementById('user-name');

const escapeHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
document.getElementById('a-date').value = new Date().toISOString().slice(0, 10);

async function checkSession() {
  const res = await fetch('/api/auth/me');
  if (res.ok) {
    const user = await res.json();
    userNameEl.textContent = user.name;
    authView.classList.add('hidden');
    appView.classList.remove('hidden');
    userBar.classList.remove('hidden');
    loadApplications();
  } else {
    authView.classList.remove('hidden');
    appView.classList.add('hidden');
    userBar.classList.add('hidden');
  }
}

async function loadApplications() {
  const q = document.getElementById('search-q').value.trim();
  const status = document.getElementById('filter-status').value;
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (status) params.set('status', status);

  const res = await fetch(`/api/applications?${params.toString()}`);
  if (!res.ok) return;
  const data = await res.json();

  for (const st of ['Applied', 'Interview', 'Offer', 'Rejected']) {
    document.getElementById(`cnt-${st}`).textContent = data.summary[st] || 0;
  }

  const tbody = document.getElementById('apps-body');
  if (data.applications.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" style="color:#5c6878">No applications match your filter.</td></tr>';
    return;
  }

  tbody.innerHTML = data.applications.map((a) => `
    <tr>
      <td><strong>${escapeHtml(a.company)}</strong>${a.job_url ? `<br><a href="${escapeHtml(a.job_url)}" target="_blank" rel="noopener noreferrer" style="font-size:.8rem">Job link ↗</a>` : ''}</td>
      <td>${escapeHtml(a.role)}</td>
      <td>${escapeHtml(a.applied_date)}</td>
      <td>
        <select onchange="updateStatus(${a.id}, this.value)">
          ${['Applied', 'Interview', 'Offer', 'Rejected'].map((st) => `<option value="${st}" ${a.status === st ? 'selected' : ''}>${st}</option>`).join('')}
        </select>
      </td>
      <td>${escapeHtml(a.notes)}</td>
      <td><button type="button" class="danger" onclick="deleteApp(${a.id})">Delete</button></td>
    </tr>
  `).join('');
}

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: document.getElementById('l-email').value,
      password: document.getElementById('l-pass').value
    })
  });
  const data = await res.json();
  if (res.ok) checkSession();
  else document.getElementById('l-msg').textContent = data.error;
});

document.getElementById('register-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: document.getElementById('r-name').value,
      email: document.getElementById('r-email').value,
      password: document.getElementById('r-pass').value
    })
  });
  const data = await res.json();
  if (res.ok) checkSession();
  else document.getElementById('r-msg').textContent = data.error;
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  await fetch('/api/auth/logout', { method: 'POST' });
  checkSession();
});

document.getElementById('add-app-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await fetch('/api/applications', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      company: document.getElementById('a-company').value,
      role: document.getElementById('a-role').value,
      status: document.getElementById('a-status').value,
      applied_date: document.getElementById('a-date').value,
      job_url: document.getElementById('a-url').value,
      notes: document.getElementById('a-notes').value
    })
  });
  if (res.ok) {
    e.target.reset();
    document.getElementById('a-date').value = new Date().toISOString().slice(0, 10);
    loadApplications();
  }
});

document.getElementById('search-q').addEventListener('input', loadApplications);
document.getElementById('filter-status').addEventListener('change', loadApplications);

window.updateStatus = async function (id, status) {
  await fetch(`/api/applications/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status })
  });
  loadApplications();
};

window.deleteApp = async function (id) {
  if (!confirm('Delete this application?')) return;
  const res = await fetch(`/api/applications/${id}`, { method: 'DELETE' });
  if (res.ok) loadApplications();
};

checkSession();