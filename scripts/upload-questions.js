const fs = require('fs');
const path = require('path');

(async () => {
  try {
    const fileArg = process.argv[2];
    const filePath = path.resolve(fileArg || path.join(__dirname, '..', 'questions.json'));
    if (!fs.existsSync(filePath)) {
      console.error('Dosya bulunamadı:', filePath);
      process.exit(1);
    }

    const body = fs.readFileSync(filePath, 'utf8');
    const res = await fetch('http://localhost:3001/api/upload-questions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body
    });

    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = text; }

    console.log('HTTP', res.status);
    console.log('Response:', data);
    if (!res.ok) process.exit(2);
  } catch (err) {
    console.error('Upload hatası:', err.message || err);
    process.exit(1);
  }
})();