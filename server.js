const express = require('express');
const fetch = (...args) => import('node-fetch').then(({ default: f }) => f(...args));
const path = require('path');
require('dotenv').config();
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const { promisify } = require('util');

const app = express();
app.use(express.json());
app.use(cors());
app.use(express.static(path.join(__dirname)));

const DB_PATH = path.join(__dirname, 'questions.db');
// SQLite init
const db = new sqlite3.Database(DB_PATH);
const dbRun = promisify(db.run.bind(db));
const dbAll = promisify(db.all.bind(db));
const dbGet = promisify(db.get.bind(db));

async function initDb() {
  await dbRun(`CREATE TABLE IF NOT EXISTS questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    se_qid INTEGER UNIQUE,
    title TEXT,
    body TEXT,
    link TEXT,
    creation_date INTEGER
  )`);
  await dbRun(`CREATE TABLE IF NOT EXISTS answers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    se_aid INTEGER UNIQUE,
    question_se_qid INTEGER,
    body TEXT,
    is_accepted INTEGER
  )`);
  // Yeni: kullanıcı denemelerini tutmak için attempts tablosu
  await dbRun(`CREATE TABLE IF NOT EXISTS attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question_se_qid INTEGER,
    selected_se_aid INTEGER,
    correct INTEGER,
    created_at INTEGER    # VS Code terminalinde (sunucu başka terminalde çalışıyorsa önce durdurun)
    node server.js
  )`);
}
initDb().catch(console.error);

// helper: fetch answers for multiple question ids
async function fetchAnswersForQuestionIds(ids) {
  if (!ids || ids.length === 0) return [];
  const idsParam = ids.join(';');
  const url = `https://api.stackexchange.com/2.3/questions/${idsParam}/answers?order=desc&sort=votes&site=stackoverflow&filter=withbody&pagesize=100`;
  const res = await fetch(url);
  const json = await res.json();
  return json.items || [];
}

// Import questions (and answers) from StackOverflow by tag
app.get('/api/import-stackoverflow', async (req, res) => {
  try {
    const tag = req.query.tag || 'javascript';
    const amount = Math.min(parseInt(req.query.amount || '10'), 50);
    // fetch questions
    const qUrl = `https://api.stackexchange.com/2.3/questions?pagesize=${amount}&order=desc&sort=activity&tagged=${encodeURIComponent(tag)}&site=stackoverflow&filter=withbody`;
    const rq = await fetch(qUrl);
    const qJson = await rq.json();
    const items = qJson.items || [];

    const qids = items.map(i => i.question_id);
    const answers = await fetchAnswersForQuestionIds(qids);

    // insert questions
    for (const q of items) {
      try {
        await dbRun(
          `INSERT OR IGNORE INTO questions (se_qid, title, body, link, creation_date) VALUES (?, ?, ?, ?, ?)`,
          [q.question_id, q.title, q.body || '', q.link || '', q.creation_date || 0]
        );
      } catch (e) {
        console.error('insert question error', e);
      }
    }

    // insert answers
    for (const a of answers) {
      try {
        await dbRun(
          `INSERT OR IGNORE INTO answers (se_aid, question_se_qid, body, is_accepted) VALUES (?, ?, ?, ?)`,
          [a.answer_id, a.question_id, a.body || '', a.is_accepted ? 1 : 0]
        );
      } catch (e) {
        console.error('insert answer error', e);
      }
    }

    res.json({ importedQuestions: items.length, importedAnswers: answers.length });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/questions?search=term&limit=10
// returns questions with answers array
app.get('/api/questions', async (req, res) => {
  try {
    const search = req.query.search || '';
    const limit = Math.min(parseInt(req.query.limit || '10'), 100);
    const where = search ? `WHERE title LIKE ? OR body LIKE ?` : '';
    const params = search ? [`%${search}%`, `%${search}%`] : [];
    const qs = await dbAll(`SELECT * FROM questions ${where} ORDER BY creation_date DESC LIMIT ?`, [...params, limit]);
    const qids = qs.map(q => q.se_qid);
    let answers = [];
    if (qids.length) {
      answers = await dbAll(`SELECT * FROM answers WHERE question_se_qid IN (${qids.map(()=>'?').join(',')})`, qids);
    }
    // attach answers to each question
    const mapAnswers = {};
    for (const a of answers) {
      mapAnswers[a.question_se_qid] = mapAnswers[a.question_se_qid] || [];
      mapAnswers[a.question_se_qid].push({
        id: a.id,
        se_aid: a.se_aid,
        body: a.body,
        is_accepted: !!a.is_accepted
      });
    }
    const result = qs.map(q => ({
      id: q.id,
      se_qid: q.se_qid,
      title: q.title,
      body: q.body,
      link: q.link,
      creation_date: q.creation_date,
      answers: (mapAnswers[q.se_qid] || [])
    }));
    res.json({ count: result.length, questions: result });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// existing chat endpoint (kept if you want)...
app.post('/api/chat', async (req, res) => {
  res.status(501).json({ error: 'Chat endpoint disabled for now. Use /api/questions or import.' });
});

// Yeni endpoint: kullanıcı cevabı gönderir, doğru/yanlış döner ve DB'ye kaydeder
app.post('/api/submit-answer', async (req, res) => {
  try {
    const { question_se_qid, selected_se_aid } = req.body;
    if (!question_se_qid || !selected_se_aid) {
      return res.status(400).json({ error: 'question_se_qid and selected_se_aid required' });
    }

    // Seçilen cevabın accepted olup olmadığına bak
    const ans = await dbGet(`SELECT is_accepted FROM answers WHERE se_aid = ? AND question_se_qid = ?`, [selected_se_aid, question_se_qid]);
    const correct = (ans && ans.is_accepted) ? 1 : 0;

    await dbRun(`INSERT INTO attempts (question_se_qid, selected_se_aid, correct, created_at) VALUES (?, ?, ?, ?)`,
      [question_se_qid, selected_se_aid, correct, Date.now()]);

    res.json({ correct: !!correct });
  } catch (err) {
    console.error('submit-answer error:', err);
    res.status(500).json({ error: err.message });
  }
});

// (İsteğe bağlı) kullanıcı skorlarını çekmek için endpoint
app.get('/api/attempts/summary', async (req, res) => {
  try {
    const row = await dbGet(`SELECT COUNT(*) as total, SUM(correct) as correct FROM attempts`);
    res.json({ total: row?.total || 0, correct: row?.correct || 0 });
  } catch (err) {
    console.error('attempts summary error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Tek soru ekleme: { title, body, answers: [{body, is_accepted}] }
app.post('/api/add-question', async (req, res) => {
  try {
    const { title, body, answers } = req.body;
    if (!title) return res.status(400).json({ error: 'title required' });

    // create a synthetic se_qid so existing queries (which use se_qid) keep working
    const syntheticQid = Date.now(); // unique
    await dbRun(
      `INSERT INTO questions (se_qid, title, body, link, creation_date) VALUES (?, ?, ?, ?, ?)`,
      [syntheticQid, title, body || '', '', Date.now()]
    );

    if (Array.isArray(answers)) {
      let i = 1;
      for (const a of answers) {
        const syntheticAid = syntheticQid * 1000 + i++;
        await dbRun(
          `INSERT OR IGNORE INTO answers (se_aid, question_se_qid, body, is_accepted) VALUES (?, ?, ?, ?)`,
          [syntheticAid, syntheticQid, a.body || '', a.is_accepted ? 1 : 0]
        );
      }
    }

    res.json({ ok: true, se_qid: syntheticQid });
  } catch (err) {
    console.error('add-question error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Toplu JSON yükleme: body = { questions: [ {title,body,answers:[{body,is_accepted}]} ] }
app.post('/api/upload-questions', async (req, res) => {
  try {
    const { questions } = req.body;
    if (!Array.isArray(questions)) return res.status(400).json({ error: 'questions array required' });
    let imported = 0;
    for (const q of questions) {
      const syntheticQid = Date.now() + Math.floor(Math.random()*1000);
      // INSERT OR IGNORE ile duplicate se_qid durumunu yoksay
      await dbRun(
        `INSERT OR IGNORE INTO questions (se_qid, title, body, link, creation_date) VALUES (?, ?, ?, ?, ?)`,
        [syntheticQid, q.title || '', q.body || '', q.link || '', Date.now()]
      );
      if (Array.isArray(q.answers)) {
        let i = 1;
        for (const a of q.answers) {
          const syntheticAid = syntheticQid * 1000 + i++;
          await dbRun(
            `INSERT OR IGNORE INTO answers (se_aid, question_se_qid, body, is_accepted) VALUES (?, ?, ?, ?)`,
            [syntheticAid, syntheticQid, a.body || '', a.is_accepted ? 1 : 0]
          );
        }
      }
      imported++;
    }
    res.json({ ok: true, imported });
  } catch (err) {
    console.error('upload-questions error:', err);
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));