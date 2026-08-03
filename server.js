const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');
const { readDB, writeDB, fid } = require('./db');

const app = express();
app.use(cors());
app.use(express.json({ limit: '8mb' })); // generous limit: payment screenshots are base64-encoded images
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;

function getSecret(){ return readDB().jwtSecret; }
function sign(payload){ return jwt.sign(payload, getSecret(), { expiresIn: '30d' }); }

function authRequired(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Not logged in.' });
  try { req.user = jwt.verify(token, getSecret()); next(); }
  catch (e) { return res.status(401).json({ error: 'Session expired. Please log in again.' }); }
}
function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admins only.' });
  next();
}

function scholarPublic(s) {
  const { accessCodeHash, ...rest } = s;
  return rest;
}
function assignScholarNumber(db){
  const n = db.nextScholarNumber || 1;
  db.nextScholarNumber = n + 1;
  return 'YRC-' + String(n).padStart(4, '0');
}
function blankChapterStatus(db){
  const m = {};
  (db.chapterDefs || []).forEach(c => { m[c.id] = 'Not Started'; });
  return m;
}

// ---------- AUTH ----------

app.get('/api/scholars/public-list', (req, res) => {
  // Unauthenticated: just enough to populate the "who are you" dropdown on login. No sensitive data.
  const db = readDB();
  res.json(db.scholars.filter(s => s.status !== 'pending').map(s => ({ id: s.id, name: s.name })));
});

app.post('/api/auth/admin-login', (req, res) => {
  const { pin } = req.body || {};
  const db = readDB();
  if (!pin || !bcrypt.compareSync(pin, db.admin.pinHash)) {
    return res.status(401).json({ error: 'Incorrect PIN.' });
  }
  res.json({ token: sign({ role: 'admin' }), role: 'admin' });
});

app.post('/api/auth/scholar-login', (req, res) => {
  const { scholarId, accessCode } = req.body || {};
  const db = readDB();
  const s = db.scholars.find(x => x.id === scholarId);
  if (!s) return res.status(401).json({ error: 'Scholar not found.' });
  if (s.status === 'pending') return res.status(403).json({ error: 'Your registration is still pending approval from your consultant.' });
  if (!bcrypt.compareSync(String(accessCode || ''), s.accessCodeHash)) {
    return res.status(401).json({ error: "That code doesn't match. Check with your consultant." });
  }
  res.json({ token: sign({ role: 'scholar', id: s.id }), role: 'scholar', id: s.id });
});

app.post('/api/auth/change-admin-pin', authRequired, adminOnly, (req, res) => {
  const { currentPin, newPin } = req.body || {};
  const db = readDB();
  if (!bcrypt.compareSync(String(currentPin || ''), db.admin.pinHash)) {
    return res.status(401).json({ error: 'Current PIN is incorrect.' });
  }
  if (!newPin || String(newPin).length < 4) return res.status(400).json({ error: 'New PIN must be at least 4 characters.' });
  db.admin.pinHash = bcrypt.hashSync(String(newPin), 10);
  writeDB(db);
  res.json({ ok: true });
});

// ---------- FULL STATE (admin: full read/write; scholar: scoped read) ----------

app.get('/api/state', authRequired, (req, res) => {
  const db = readDB();
  if (req.user.role === 'admin') {
    return res.json({
      customFields: db.customFields, paymentOptions: db.paymentOptions,
      chapterDefs: db.chapterDefs, nextScholarNumber: db.nextScholarNumber,
      scholars: db.scholars.map(scholarPublic)
    });
  }
  const s = db.scholars.find(x => x.id === req.user.id);
  if (!s) return res.status(404).json({ error: 'Scholar record not found.' });
  res.json({
    customFields: db.customFields, paymentOptions: db.paymentOptions,
    chapterDefs: db.chapterDefs, nextScholarNumber: db.nextScholarNumber,
    scholars: [scholarPublic(s)]
  });
});

app.put('/api/state', authRequired, adminOnly, (req, res) => {
  const db = readDB();
  const { customFields, paymentOptions, chapterDefs, scholars } = req.body || {};
  if (customFields) db.customFields = customFields;
  if (paymentOptions) db.paymentOptions = paymentOptions;
  if (chapterDefs) db.chapterDefs = chapterDefs;
  if (scholars) {
    // Preserve server-side-only secrets (accessCodeHash) that the client never sees.
    db.scholars = scholars.map(incoming => {
      const existing = db.scholars.find(x => x.id === incoming.id);
      return existing ? { ...incoming, accessCodeHash: existing.accessCodeHash } : incoming;
    });
  }
  writeDB(db);
  res.json({ ok: true });
});

// ---------- Admin: create a scholar directly (assigns access code + scholar number) ----------

app.post('/api/scholars', authRequired, adminOnly, (req, res) => {
  const { name, accessCode } = req.body || {};
  if (!name || !accessCode) return res.status(400).json({ error: 'Name and an access code are required.' });
  const db = readDB();
  const s = {
    id: 'S' + Date.now().toString(36) + Math.floor(Math.random()*1000),
    name, scholarNumber: assignScholarNumber(db),
    accessCodeHash: bcrypt.hashSync(String(accessCode), 10),
    status: 'active',
    chapterStatus: blankChapterStatus(db),
    payments: [], nextAction: '', deadline: '',
    customValues: {}, profileCompleted: false
  };
  db.scholars.push(s);
  writeDB(db);
  res.status(201).json(scholarPublic(s));
});

app.post('/api/scholars/:id/reset-code', authRequired, adminOnly, (req, res) => {
  const { newCode } = req.body || {};
  if (!newCode) return res.status(400).json({ error: 'Enter a new access code.' });
  const db = readDB();
  const s = db.scholars.find(x => x.id === req.params.id);
  if (!s) return res.status(404).json({ error: 'Scholar not found.' });
  s.accessCodeHash = bcrypt.hashSync(String(newCode), 10);
  writeDB(db);
  res.json({ ok: true });
});

// ---------- Public self-registration ----------

app.post('/api/register', (req, res) => {
  const { name, accessCode, customValues } = req.body || {};
  if (!name || !accessCode) return res.status(400).json({ error: 'Name and a 4-digit access code are required.' });
  const db = readDB();
  const s = {
    id: 'S' + Date.now().toString(36) + Math.floor(Math.random()*1000),
    name, scholarNumber: assignScholarNumber(db),
    accessCodeHash: bcrypt.hashSync(String(accessCode), 10),
    status: 'pending',
    chapterStatus: blankChapterStatus(db),
    payments: [], nextAction: '', deadline: '',
    customValues: customValues || {}, profileCompleted: false
  };
  db.scholars.push(s);
  writeDB(db);
  res.status(201).json({ ok: true });
});

app.post('/api/scholars/:id/approve', authRequired, adminOnly, (req, res) => {
  const db = readDB();
  const s = db.scholars.find(x => x.id === req.params.id);
  if (!s) return res.status(404).json({ error: 'Scholar not found.' });
  s.status = 'active';
  writeDB(db);
  res.json(scholarPublic(s));
});
app.post('/api/scholars/:id/reject', authRequired, adminOnly, (req, res) => {
  const db = readDB();
  const before = db.scholars.length;
  db.scholars = db.scholars.filter(x => x.id !== req.params.id);
  if (db.scholars.length === before) return res.status(404).json({ error: 'Scholar not found.' });
  writeDB(db);
  res.json({ ok: true });
});

// ---------- Scholar's own narrow self-writes ----------

app.put('/api/scholars/self/profile', authRequired, (req, res) => {
  if (req.user.role !== 'scholar') return res.status(403).json({ error: 'Scholars only.' });
  const db = readDB();
  const s = db.scholars.find(x => x.id === req.user.id);
  if (!s) return res.status(404).json({ error: 'Scholar not found.' });
  const { customValues } = req.body || {};
  s.customValues = { ...s.customValues, ...(customValues || {}) };
  s.profileCompleted = true;
  writeDB(db);
  res.json(scholarPublic(s));
});

app.post('/api/scholars/self/payments/:index/screenshot', authRequired, (req, res) => {
  if (req.user.role !== 'scholar') return res.status(403).json({ error: 'Scholars only.' });
  const db = readDB();
  const s = db.scholars.find(x => x.id === req.user.id);
  if (!s) return res.status(404).json({ error: 'Scholar not found.' });
  const idx = Number(req.params.index);
  const { screenshot } = req.body || {};
  if (!s.payments[idx]) return res.status(404).json({ error: 'Payment not found.' });
  if (!screenshot) return res.status(400).json({ error: 'No image received.' });
  s.payments[idx].screenshot = screenshot;
  writeDB(db);
  res.json(scholarPublic(s));
});

app.listen(PORT, () => {
  console.log(`Yes Research Consultancy server running on port ${PORT}`);
});
