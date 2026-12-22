const express = require('express');
const crypto = require('node:crypto');
const path = require('node:path');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || 'dev-secret-change-in-prod';

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- Password & Signed Cookie Helpers ---
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, originalHash] = String(stored).split(':');
  if (!salt || !originalHash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(candidate, Buffer.from(originalHash, 'hex'));
}

function signToken(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    return JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return out;
}

function requireAuth(req, res, next) {
  const cookies = parseCookies(req.headers.cookie);
  const payload = verifyToken(cookies.jt_sid);
  if (!payload || !payload.id) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  req.user = payload;
  next();
}

function setSessionCookie(res, user) {
  const token = signToken({ id: user.id, name: user.name, email: user.email });
  res.setHeader('Set-Cookie', `jt_sid=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800`);
}

// --- Auth Routes ---
app.post('/api/auth/register', (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password || String(password).length < 6) {
    return res.status(400).json({ error: 'Name, email, and a password (6+ chars) are required.' });
  }

  try {
    const pwHash = hashPassword(String(password));
    const info = db.prepare(
      'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)'
    ).run(name.trim(), email.trim().toLowerCase(), pwHash);

    const user = { id: Number(info.lastInsertRowid), name: name.trim(), email: email.trim().toLowerCase() };
    setSessionCookie(res, user);
    res.status(201).json(user);
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    res.status(500).json({ error: 'Registration failed.' });
  }
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').trim().toLowerCase());
  if (!user || !verifyPassword(String(password || ''), user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const safeUser = { id: user.id, name: user.name, email: user.email };
  setSessionCookie(res, safeUser);
  res.json(safeUser);
});

app.post('/api/auth/logout', (req, res) => {
  res.setHeader('Set-Cookie', 'jt_sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json(req.user);
});

// --- Application Routes (User-Scoped) ---
app.get('/api/applications', requireAuth, (req, res) => {
  const { status, q } = req.query;
  const conditions = ['user_id = ?'];
  const params = [req.user.id];

  if (status && ['Applied', 'Interview', 'Offer', 'Rejected'].includes(status)) {
    conditions.push('status = ?');
    params.push(status);
  }
  if (q && String(q).trim()) {
    conditions.push('(company LIKE ? OR role LIKE ?)');
    const term = `%${String(q).trim()}%`;
    params.push(term, term);
  }

  const rows = db.prepare(`
    SELECT * FROM applications
    WHERE ${conditions.join(' AND ')}
    ORDER BY applied_date DESC, id DESC
  `).all(...params);

  const counts = db.prepare(`
    SELECT status, COUNT(*) AS count
    FROM applications
    WHERE user_id = ?
    GROUP BY status
  `).all(req.user.id);

  const summary = { Applied: 0, Interview: 0, Offer: 0, Rejected: 0 };
  for (const c of counts) summary[c.status] = c.count;

  res.json({ summary, applications: rows });
});

app.post('/api/applications', requireAuth, (req, res) => {
  const { company, role, status, job_url, notes, applied_date } = req.body;
  if (!company || !role) {
    return res.status(400).json({ error: 'Company and role are required.' });
  }

  const validStatus = ['Applied', 'Interview', 'Offer', 'Rejected'].includes(status) ? status : 'Applied';
  const date = applied_date || new Date().toISOString().slice(0, 10);

  const info = db.prepare(`
    INSERT INTO applications (user_id, company, role, status, job_url, notes, applied_date)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(req.user.id, company.trim(), role.trim(), validStatus, (job_url || '').trim(), (notes || '').trim(), date);

  const created = db.prepare('SELECT * FROM applications WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(created);
});

app.patch('/api/applications/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM applications WHERE id = ? AND user_id = ?').get(id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'Application not found.' });

  const nextStatus = ['Applied', 'Interview', 'Offer', 'Rejected'].includes(req.body.status)
    ? req.body.status
    : existing.status;
  const nextNotes = req.body.notes !== undefined ? String(req.body.notes).trim() : existing.notes;

  db.prepare('UPDATE applications SET status = ?, notes = ? WHERE id = ? AND user_id = ?')
    .run(nextStatus, nextNotes, id, req.user.id);

  const updated = db.prepare('SELECT * FROM applications WHERE id = ?').get(id);
  res.json(updated);
});

app.delete('/api/applications/:id', requireAuth, (req, res) => {
  const info = db.prepare('DELETE FROM applications WHERE id = ? AND user_id = ?')
    .run(Number(req.params.id), req.user.id);

  if (info.changes === 0) return res.status(404).json({ error: 'Application not found.' });
  res.json({ deleted: true });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Job Tracker running at http://localhost:${PORT}`);
  });
}

module.exports = app;