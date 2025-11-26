const express = require('express');
const path = require('path');
const bodyParser = require('body-parser');
const sqlite3 = require('sqlite3').verbose();
const multer = require('multer');
const fs = require('fs');
const { parse } = require('csv-parse/sync');

const app = express();
const upload = multer({ dest: path.join(__dirname, 'tmp') });

app.use(bodyParser.json({ limit: '20mb' }));
app.use(express.static(path.join(__dirname, 'assets')));

// --- yeni: exports dizinini oluştur ve statik olarak sun ---
const EXPORT_DIR = path.join(__dirname, 'exports');
if (!fs.existsSync(EXPORT_DIR)) fs.mkdirSync(EXPORT_DIR, { recursive: true });
app.use('/exports', express.static(EXPORT_DIR));

// ADMIN token (env ile verin; default = change-me)
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'sena'; 
function isValidToken(req){
  const header = (req.get('x-admin-token') || '').trim();
  const bearer = (req.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  const q = (req.query.token || '').trim();
  return header === ADMIN_TOKEN || bearer === ADMIN_TOKEN || q === ADMIN_TOKEN;
}
function adminAuth(req,res,next){
  if(isValidToken(req)) return next();
  res.status(401).send('Unauthorized');
}

// open/create DB
const db = new sqlite3.Database(path.join(__dirname, 'questions.db'));
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    se_qid TEXT UNIQUE,
    title TEXT,
    body TEXT
    -- category and difficulty sütunları gerekirse aşağıda eklenecek via migration
  )`);

  // migration: varsa ek sütunlar yoksa ekle
  db.all("PRAGMA table_info('questions')", (err, cols) => {
    if (err) return console.error('PRAGMA error', err);
    const names = (cols || []).map(c => c.name);
    if (!names.includes('category')) {
      db.run("ALTER TABLE questions ADD COLUMN category TEXT", (e)=>{ if(e) console.error(e); else console.log('Added column: category'); });
    }
    if (!names.includes('difficulty')) {
      db.run("ALTER TABLE questions ADD COLUMN difficulty TEXT", (e)=>{ if(e) console.error(e); else console.log('Added column: difficulty'); });
    }
  });
});

// PUBLIC: list with optional search & pagination
// GET /api/questions?q=term&page=1&pageSize=20
app.get('/api/questions', (req, res) => {
  const q = (req.query.q || '').trim();
  const page = Math.max(1, parseInt(req.query.page||'1',10));
  const pageSize = Math.min(200, Math.max(5, parseInt(req.query.pageSize||'50',10)));
  const offset = (page-1)*pageSize;

  const where = q ? 'WHERE title LIKE ? OR body LIKE ?' : '';
  const params = q ? [`%${q}%`,`%${q}%`] : [];

  db.get(`SELECT COUNT(1) as cnt FROM questions ${where}`, params, (err,countRow)=>{
    if(err) return res.status(500).json({ error: err.message });
    const total = countRow ? countRow.cnt : 0;
    // include category and difficulty
    db.all(`SELECT se_qid, title, body, category, difficulty FROM questions ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, params.concat([pageSize, offset]), (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ questions: rows, total, page, pageSize });
    });
  });
});

// Protected endpoints (admin only)
app.post('/api/add-question', adminAuth, (req, res) => {
  const { se_qid, title, body, category, difficulty } = req.body;
  const id = se_qid || (Date.now() + Math.random().toString(36).slice(2,8));
  db.run('INSERT OR REPLACE INTO questions(se_qid,title,body,category,difficulty) VALUES(?,?,?,?,?)', [id, title||'', body||'', category||'', difficulty||''], function(err){
    if(err) return res.status(500).json({ error: err.message });
    res.json({ ok: true, se_qid: id, rowid: this.lastID });
  });
});

app.put('/api/update-question/:se_qid', adminAuth, (req, res) => {
  const se_qid = req.params.se_qid;
  const { title, body, category, difficulty } = req.body;
  db.run('UPDATE questions SET title = ?, body = ?, category = ?, difficulty = ? WHERE se_qid = ?', [title||'', body||'', category||'', difficulty||'', se_qid], function(err){
    if(err) return res.status(500).json({ error: err.message });
    res.json({ ok: true, changes: this.changes });
  });
});

// upload JSON (payload items may include category,difficulty)
app.post('/api/upload-json', adminAuth, (req, res) => {
  const payload = Array.isArray(req.body) ? req.body : (req.body.questions || []);
  if(!payload.length) return res.status(400).json({ error: 'Empty payload' });
  const stmt = db.prepare('INSERT OR REPLACE INTO questions(se_qid,title,body,category,difficulty) VALUES(?,?,?,?,?)');
  db.serialize(()=>{
    db.run('BEGIN TRANSACTION');
    for(const q of payload){
      const id = q.se_qid || (Date.now() + Math.random().toString(36).slice(2,8));
      stmt.run(id, q.title||'', q.body||'', q.category||'', q.difficulty||'');
    }
    db.run('COMMIT', ()=> {
      stmt.finalize();
      res.json({ ok: true, inserted: payload.length });
    });
  });
});

// upload CSV (expects headers: se_qid,title,body[,category,difficulty] OR title,body[,category,difficulty])
app.post('/api/upload-csv', adminAuth, upload.single('file'), (req, res) => {
  if(!req.file) return res.status(400).json({ error: 'No file' });
  try {
    const text = fs.readFileSync(req.file.path, 'utf8');
    const records = parse(text, { columns: true, skip_empty_lines: true });
    const stmt = db.prepare('INSERT OR REPLACE INTO questions(se_qid,title,body,category,difficulty) VALUES(?,?,?,?,?)');
    db.serialize(()=>{
      db.run('BEGIN TRANSACTION');
      for(const r of records){
        const id = (r.se_qid && r.se_qid.trim()) ? r.se_qid.trim() : (Date.now() + Math.random().toString(36).slice(2,8));
        const title = r.title || r.Title || '';
        const body = r.body || r.Body || '';
        const category = r.category || r.Category || '';
        const difficulty = r.difficulty || r.Difficulty || '';
        stmt.run(id, title, body, category, difficulty);
      }
      db.run('COMMIT', ()=> {
        stmt.finalize();
        fs.unlinkSync(req.file.path);
        res.json({ ok: true, inserted: records.length });
      });
    });
  } catch(err){
    if(req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/export-csv', adminAuth, (req, res) => {
  db.all('SELECT se_qid,title,body,category,difficulty FROM questions ORDER BY id DESC', (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    const header = 'se_qid,title,body,category,difficulty\n';
    const lines = rows.map(r => {
      const s = v => `"${String(v||'').replace(/"/g,'""')}"`;
      return [s(r.se_qid), s(r.title), s(r.body), s(r.category), s(r.difficulty)].join(',');
    }).join('\n');
    res.setHeader('Content-disposition', 'attachment; filename=questions.csv');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.send(header + lines);
  });
});

// export-csv-save route
app.post('/api/export-csv-save', adminAuth, (req, res) => {
  db.all('SELECT se_qid,title,body,category,difficulty FROM questions ORDER BY id DESC', (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    const header = 'se_qid,title,body,category,difficulty\n';
    const lines = rows.map(r => {
      const s = v => `"${String(v||'').replace(/"/g,'""')}"`;
      return [s(r.se_qid), s(r.title), s(r.body), s(r.category), s(r.difficulty)].join(',');
    }).join('\n');
    const filename = `questions-${Date.now()}.csv`;
    const full = path.join(EXPORT_DIR, filename);
    try {
      fs.writeFileSync(full, header + lines, 'utf8');
      res.json({ ok:true, url: `/exports/${filename}`, filename });
    } catch(writeErr){
      res.status(500).json({ error: writeErr.message });
    }
  });
});

// protect admin page route
app.get('/admin', adminAuth, (req, res) => {
  res.sendFile(path.join(__dirname, 'assets', 'admin.html'));
});

const PORT = process.env.PORT || 3001;
const HOST = '0.0.0.0';
app.listen(PORT, HOST, ()=> {
  console.log('Admin server listening on', `${HOST}:${PORT}`);
});