const fs = require('fs');
const path = require('path');

const input = process.argv[2] || 'c:\\Users\\WIN 10\\Downloads\\_MConverter.eu_etik_ikilem_sorulari.json';
const output = process.argv[3] || path.join(__dirname, '..', 'questions.json');

const txt = fs.readFileSync(input, 'utf8');
const lines = txt.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

const questions = lines.map(l => ({
  title: l.replace(/^\d+\.\s*/, '').trim(),
  body: '',
  answers: []
}));

fs.writeFileSync(output, JSON.stringify({ questions }, null, 2), 'utf8');
console.log('Oluşturuldu:', output, '— soru sayısı:', questions.length);