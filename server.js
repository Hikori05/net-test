const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3456;
const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const QUESTIONS_PATH = path.join(DATA_DIR, 'questions.json');
const STATS_PATH = path.join(DATA_DIR, 'stats.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function defaultStats() {
  return {
    version: 1,
    updatedAt: null,
    questions: {},
    sessions: [],
  };
}

function readStats() {
  try {
    if (!fs.existsSync(STATS_PATH)) {
      const init = defaultStats();
      writeStats(init);
      return init;
    }
    const raw = fs.readFileSync(STATS_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaultStats();
    return {
      version: 1,
      updatedAt: parsed.updatedAt || null,
      questions: parsed.questions && typeof parsed.questions === 'object' ? parsed.questions : {},
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
    };
  } catch (err) {
    console.error('Failed to read stats.json:', err);
    return defaultStats();
  }
}

function writeStats(stats) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = STATS_PATH + '.tmp';
  stats.updatedAt = new Date().toISOString();
  fs.writeFileSync(tmpPath, JSON.stringify(stats, null, 2), 'utf-8');
  fs.renameSync(tmpPath, STATS_PATH);
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => {
      data += chunk;
      if (data.length > 5 * 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (e) {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function recordAnswer(stats, qid, isCorrect) {
  const key = String(qid);
  if (!stats.questions[key]) {
    stats.questions[key] = {
      attempts: 0,
      correct: 0,
      wrong: 0,
      streak: 0,
      lastResult: null,
      lastAnsweredAt: null,
      history: [],
    };
  }
  const q = stats.questions[key];
  q.attempts += 1;
  if (isCorrect) {
    q.correct += 1;
    q.streak = (q.streak || 0) + 1;
    q.lastResult = 'correct';
  } else {
    q.wrong += 1;
    q.streak = 0;
    q.lastResult = 'wrong';
  }
  q.lastAnsweredAt = new Date().toISOString();
  q.history = [...(q.history || []), Boolean(isCorrect)].slice(-10);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  // API endpoints
  if (pathname === '/api/questions' && req.method === 'GET') {
    try {
      const raw = fs.readFileSync(QUESTIONS_PATH, 'utf-8');
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(raw);
    } catch (err) {
      sendJson(res, 500, { error: 'Nie udało się wczytać questions.json' });
    }
    return;
  }

  if (pathname === '/api/stats' && req.method === 'GET') {
    sendJson(res, 200, readStats());
    return;
  }

  if (pathname === '/api/stats/answer' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const stats = readStats();
      if (Array.isArray(body.answers)) {
        for (const item of body.answers) {
          recordAnswer(stats, item.questionId, Boolean(item.isCorrect));
        }
      } else if (body.questionId !== undefined) {
        recordAnswer(stats, body.questionId, Boolean(body.isCorrect));
      } else {
        sendJson(res, 400, { error: 'Brak questionId' });
        return;
      }
      writeStats(stats);
      sendJson(res, 200, stats);
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  if (pathname === '/api/stats/session' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const stats = readStats();
      stats.sessions.unshift({
        id: Date.now().toString(36),
        date: new Date().toISOString(),
        mode: body.mode || 'unknown',
        modeLabel: body.modeLabel || body.mode || 'Test',
        total: Number(body.total) || 0,
        correct: Number(body.correct) || 0,
        durationSec: Number(body.durationSec) || 0,
        wrongIds: Array.isArray(body.wrongIds) ? body.wrongIds : [],
      });
      stats.sessions = stats.sessions.slice(0, 100);
      writeStats(stats);
      sendJson(res, 200, stats);
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  if (pathname === '/api/stats/import' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      if (!body || typeof body !== 'object' || typeof body.questions !== 'object') {
        sendJson(res, 400, { error: 'Nieprawidłowy format pliku stats.json' });
        return;
      }
      const cleaned = {
        version: 1,
        updatedAt: new Date().toISOString(),
        questions: body.questions || {},
        sessions: Array.isArray(body.sessions) ? body.sessions : [],
      };
      writeStats(cleaned);
      sendJson(res, 200, cleaned);
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  if (pathname === '/api/stats/reset' && req.method === 'POST') {
    const fresh = defaultStats();
    writeStats(fresh);
    sendJson(res, 200, fresh);
    return;
  }

  // Static files from public/
  let relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  relPath = path.normalize(relPath);
  if (relPath.startsWith('..') || path.isAbsolute(relPath)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  const filePath = path.join(PUBLIC_DIR, relPath);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.png' || ext === '.jpg' ? 'public, max-age=86400' : 'no-store',
    });
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Net-Test działa pod adresem: http://localhost:${PORT}`);
  console.log(`Statystyki zapisywane w: ${STATS_PATH}`);
});
