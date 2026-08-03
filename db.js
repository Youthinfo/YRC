const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

function fid(){ return 'F' + Date.now().toString(36) + Math.floor(Math.random()*1000); }

function seedCustomFields(){
  return [
    { id: fid(), label: 'University', type: 'text', options: [], scholarFillable: false, role: 'university' },
    { id: fid(), label: 'Thesis Topic', type: 'text', options: [], scholarFillable: false, role: 'topic' },
    { id: fid(), label: 'Phone Number', type: 'text', options: [], scholarFillable: false, role: 'phone' },
    { id: fid(), label: 'Referred By', type: 'text', options: [], scholarFillable: false, role: null },
    { id: fid(), label: 'Total Fee Agreed (₹)', type: 'number', options: [], scholarFillable: false, role: 'fee' },
    { id: fid(), label: 'Delivery Date', type: 'date', options: [], scholarFillable: false, role: null }
  ];
}
function seedChapterDefs(){
  return [
    { id: fid(), label: 'Introduction' },
    { id: fid(), label: 'Review of Literature' },
    { id: fid(), label: 'Research Methodology' },
    { id: fid(), label: 'Data Analysis & Results' },
    { id: fid(), label: 'Findings, Conclusion & Recommendations' }
  ];
}

function ensureInit() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    const defaultPin = '1234';
    const initial = {
      jwtSecret: crypto.randomBytes(48).toString('hex'),
      admin: { pinHash: bcrypt.hashSync(defaultPin, 10) },
      customFields: seedCustomFields(),
      paymentOptions: ['UPI','Bank Transfer','Cash','Cheque','Card'],
      chapterDefs: seedChapterDefs(),
      nextScholarNumber: 1,
      scholars: []
    };
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2));
    console.log('');
    console.log('=========================================================');
    console.log(' First run: created a new database.');
    console.log(' Admin login PIN: 1234 — please change this right away');
    console.log(' (POST /api/auth/change-admin-pin once logged in).');
    console.log('=========================================================');
    console.log('');
  }
}

function readDB() {
  ensureInit();
  return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}
function writeDB(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

module.exports = { readDB, writeDB, fid };
