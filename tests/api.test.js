const test = require('node:test');
const assert = require('node:assert/strict');

// Must be set BEFORE requiring server/db
process.env.DB_FILE = ':memory:';

const app = require('../server');
const db = require('../db');

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
});

function extractCookie(res) {
  const raw = res.headers.get('set-cookie');
  return raw ? raw.split(';')[0] : '';
}

test('blocks unauthenticated requests to /api/applications', async () => {
  const res = await fetch(`${baseUrl}/api/applications`);
  assert.equal(res.status, 401);
});

test('registers user, creates/filters/updates applications, and isolates users', async () => {
  // 1. Register User A
  const regA = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Alice', email: 'alice@example.com', password: 'password123' })
  });
  assert.equal(regA.status, 201);
  const cookieA = extractCookie(regA);
  assert.ok(cookieA.startsWith('jt_sid='));

  // 2. Create two applications for User A
  const app1 = await fetch(`${baseUrl}/api/applications`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA },
    body: JSON.stringify({ company: 'Paystack', role: 'Junior Node Dev', status: 'Applied' })
  });
  assert.equal(app1.status, 201);
  const created1 = await app1.json();

  const app2 = await fetch(`${baseUrl}/api/applications`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA },
    body: JSON.stringify({ company: 'Moniepoint', role: 'Backend Intern', status: 'Interview' })
  });
  assert.equal(app2.status, 201);

  // 3. Filter by status=Interview
  const filtered = await fetch(`${baseUrl}/api/applications?status=Interview`, {
    headers: { Cookie: cookieA }
  });
  const filteredData = await filtered.json();
  assert.equal(filteredData.applications.length, 1);
  assert.equal(filteredData.applications[0].company, 'Moniepoint');

  // 4. Update status from Applied -> Offer
  const patched = await fetch(`${baseUrl}/api/applications/${created1.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: cookieA },
    body: JSON.stringify({ status: 'Offer' })
  });
  assert.equal(patched.status, 200);
  const updated = await patched.json();
  assert.equal(updated.status, 'Offer');

  // 5. Register User B and verify User B cannot modify or delete User A's record
  const regB = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Bob', email: 'bob@example.com', password: 'password123' })
  });
  assert.equal(regB.status, 201);
  const cookieB = extractCookie(regB);

  const forbiddenDelete = await fetch(`${baseUrl}/api/applications/${created1.id}`, {
    method: 'DELETE',
    headers: { Cookie: cookieB }
  });
  assert.equal(forbiddenDelete.status, 404);
});