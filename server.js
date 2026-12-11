const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3456;
const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const BANKS_INDEX_PATH = path.join(DATA_DIR, 'banks.json');
const STATS_PATH = path.join(DATA_DIR, 'stats.json');
const DEFAULT_BANK_ID = 'kolos-ts';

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

function emptyBankStats() {
  return {
    updatedAt: null,
    questions: {},
    sessions: [],
  };
}

function defaultStats() {
  return {
    version: 2,
    updatedAt: null,
    banks: {},
  };
}

function normalizeStats(parsed) {
  if (!parsed || typeof parsed !== 'object') return defaultStats();
  // Auto-migrate v1 flat stats into banks['kolos-ts']
  if (parsed.banks && typeof parsed.banks === 'object') {
    const banks = {};
    for (const [bid, bdata] of Object.entries(parsed.banks)) {
      if (bdata && typeof bdata === 'object') {
        banks[bid] = {
          updatedAt: bdata.updatedAt || null,
          questions: bdata.questions && typeof bdata.questions === 'object' ? bdata.questions : {},
          sessions: Array.isArray(bdata.sessions) ? bdata.sessions : [],
        };
      }
    }
    return { version: 2, updatedAt: parsed.updatedAt || null, banks };
  }
  const migrated = defaultStats();
  if (parsed.questions || parsed.sessions) {
    migrated.updatedAt = parsed.updatedAt || null;
    migrated.banks[DEFAULT_BANK_ID] = {
      updatedAt: parsed.updatedAt || null,
      questions: parsed.questions && typeof parsed.questions === 'object' ? parsed.questions : {},
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
    };
  }
  return migrated;
}

function readStats() {
  try {
    if (!fs.existsSync(STATS_PATH)) {
      const init = defaultStats();
      writeStats(init);
      return init;
    }
    const raw = fs.readFileSync(STATS_PATH, 'utf-8');
    return normalizeStats(JSON.parse(raw));
  } catch (err) {
    console.error('Failed to read stats.json:', err);
    return defaultStats();
  }
}

function writeStats(stats) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = STATS_PATH + '.tmp';
  stats.version = 2;
  stats.updatedAt = new Date().toISOString();
  fs.writeFileSync(tmpPath, JSON.stringify(stats, null, 2), 'utf-8');
  fs.renameSync(tmpPath, STATS_PATH);
}

function ensureBankStats(stats, bankId) {
  const id = String(bankId || DEFAULT_BANK_ID);
  if (!stats.banks[id]) {
    stats.banks[id] = emptyBankStats();
  }
  return stats.banks[id];
}

function loadBanksManifest() {
  const raw = fs.readFileSync(BANKS_INDEX_PATH, 'utf-8');
  const banks = JSON.parse(raw);
  return banks.map((b) => {
    const filePath = path.join(ROOT_DIR, b.file);
    let count = 0;
    let diagramCount = 0;
    try {
      const qs = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      count = qs.length;
      diagramCount = qs.filter((q) => Boolean(q.image)).length;
    } catch {}
    return { ...b, count, diagramCount };
  });
}

function loadBankQuestions(bankId) {
  const banks = JSON.parse(fs.readFileSync(BANKS_INDEX_PATH, 'utf-8'));
  const entry = banks.find((b) => b.id === bankId);
  if (!entry) return null;
  const filePath = path.join(ROOT_DIR, entry.file);
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 5 * 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function recordAnswer(bankStats, qid, isCorrect) {
  const key = String(qid);
  if (!bankStats.questions[key]) {
    bankStats.questions[key] = {
      attempts: 0,
      correct: 0,
      wrong: 0,
      streak: 0,
      lastResult: null,
      lastAnsweredAt: null,
      history: [],
    };
  }
  const q = bankStats.questions[key];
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
  bankStats.updatedAt = q.lastAnsweredAt;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  if (pathname === '/api/banks' && req.method === 'GET') {
    try {
      sendJson(res, 200, loadBanksManifest());
    } catch {
      sendJson(res, 500, { error: 'Nie udało się wczytać listy zestawów (banks.json)' });
    }
    return;
  }

  if (pathname.startsWith('/api/banks/') && req.method === 'GET') {
    const bankId = decodeURIComponent(pathname.slice('/api/banks/'.length));
    try {
      const qs = loadBankQuestions(bankId);
      if (!qs) {
        sendJson(res, 404, { error: `Nie znaleziono zestawu: ${bankId}` });
        return;
      }
      sendJson(res, 200, qs);
    } catch {
      sendJson(res, 500, { error: 'Błąd wczytywania pytań zestawu' });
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
      const bankStats = ensureBankStats(stats, body.bankId);
      if (Array.isArray(body.answers)) {
        for (const item of body.answers) {
          recordAnswer(bankStats, item.questionId, Boolean(item.isCorrect));
        }
      } else if (body.questionId !== undefined) {
        recordAnswer(bankStats, body.questionId, Boolean(body.isCorrect));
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
      const bankStats = ensureBankStats(stats, body.bankId);
      bankStats.sessions.unshift({
        id: Date.now().toString(36),
        date: new Date().toISOString(),
        mode: body.mode || 'unknown',
        modeLabel: body.modeLabel || body.mode || 'Test',
        total: Number(body.total) || 0,
        correct: Number(body.correct) || 0,
        durationSec: Number(body.durationSec) || 0,
        wrongIds: Array.isArray(body.wrongIds) ? body.wrongIds : [],
      });
      bankStats.sessions = bankStats.sessions.slice(0, 100);
      bankStats.updatedAt = new Date().toISOString();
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
      const normalized = normalizeStats(body);
      writeStats(normalized);
      sendJson(res, 200, normalized);
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  if (pathname === '/api/stats/reset' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const stats = readStats();
      if (body && body.bankId) {
        stats.banks[String(body.bankId)] = emptyBankStats();
        writeStats(stats);
        sendJson(res, 200, stats);
      } else {
        const fresh = defaultStats();
        writeStats(fresh);
        sendJson(res, 200, fresh);
      }
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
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
