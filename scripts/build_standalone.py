#!/usr/bin/env python3
import base64
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

MIME_BY_EXT = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
}

STANDALONE_API = r"""  const STORAGE_KEY = 'net_test_stats_v1';
  const DEFAULT_BANK_ID = 'kolos-ts';

  function emptyBankStats() {
    return { updatedAt: null, questions: {}, sessions: [] };
  }

  function defaultLocalStats() {
    return { version: 2, updatedAt: null, banks: {} };
  }

  function normalizeLocalStats(parsed) {
    if (!parsed || typeof parsed !== 'object') return defaultLocalStats();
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
    const migrated = defaultLocalStats();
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

  function readLocalStats() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultLocalStats();
      return normalizeLocalStats(JSON.parse(raw));
    } catch {
      return defaultLocalStats();
    }
  }

  function writeLocalStats(s) {
    s.version = 2;
    s.updatedAt = new Date().toISOString();
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch {}
    return s;
  }

  function ensureLocalBank(stats, bankId) {
    const id = String(bankId || DEFAULT_BANK_ID);
    if (!stats.banks[id]) stats.banks[id] = emptyBankStats();
    return stats.banks[id];
  }

  function recordLocalAnswer(bankStats, qid, isCorrect) {
    const key = String(qid);
    if (!bankStats.questions[key]) {
      bankStats.questions[key] = {
        attempts: 0, correct: 0, wrong: 0, streak: 0,
        lastResult: null, lastAnsweredAt: null, history: [],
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

  const API = {
    isStandalone: true,
    async getBanks() {
      return window.__EMBEDDED_BANKS__ || [];
    },
    async getBankQuestions(bankId) {
      return (window.__EMBEDDED_BANK_QUESTIONS__ && window.__EMBEDDED_BANK_QUESTIONS__[bankId]) || [];
    },
    async getStats() {
      return readLocalStats();
    },
    async saveAnswer(bankId, questionId, isCorrect) {
      const stats = readLocalStats();
      recordLocalAnswer(ensureLocalBank(stats, bankId), questionId, Boolean(isCorrect));
      return writeLocalStats(stats);
    },
    async saveBatchAnswers(bankId, answers) {
      const stats = readLocalStats();
      const bs = ensureLocalBank(stats, bankId);
      for (const item of answers) {
        recordLocalAnswer(bs, item.questionId, Boolean(item.isCorrect));
      }
      return writeLocalStats(stats);
    },
    async saveSession(bankId, payload) {
      const stats = readLocalStats();
      const bs = ensureLocalBank(stats, bankId);
      bs.sessions.unshift({
        id: Date.now().toString(36),
        date: new Date().toISOString(),
        mode: payload.mode || 'unknown',
        modeLabel: payload.modeLabel || payload.mode || 'Test',
        total: Number(payload.total) || 0,
        correct: Number(payload.correct) || 0,
        durationSec: Number(payload.durationSec) || 0,
        wrongIds: Array.isArray(payload.wrongIds) ? payload.wrongIds : [],
      });
      bs.sessions = bs.sessions.slice(0, 100);
      bs.updatedAt = new Date().toISOString();
      return writeLocalStats(stats);
    },
    async importStats(json) {
      if (!json || typeof json !== 'object') throw new Error('Nieprawidłowy plik JSON');
      return writeLocalStats(normalizeLocalStats(json));
    },
    async resetBankStats(bankId) {
      const stats = readLocalStats();
      if (bankId) stats.banks[String(bankId)] = emptyBankStats();
      else stats.banks = {};
      return writeLocalStats(stats);
    },
  };"""

def embed_image(img_rel):
    if not img_rel or img_rel.startswith('data:'):
        return img_rel
    img_path = os.path.join(ROOT, 'public', img_rel)
    ext = os.path.splitext(img_path)[1].lower()
    mime = MIME_BY_EXT.get(ext, 'image/png')
    with open(img_path, 'rb') as f:
        b64 = base64.b64encode(f.read()).decode('ascii')
    return f'data:{mime};base64,{b64}'

def main():
    with open(os.path.join(ROOT, 'data/banks.json'), 'r', encoding='utf-8') as f:
        banks_manifest = json.load(f)

    embedded_banks = []
    embedded_questions = {}

    total_imgs = 0
    for b in banks_manifest:
        q_path = os.path.join(ROOT, b['file'])
        with open(q_path, 'r', encoding='utf-8') as qf:
            qs = json.load(qf)
        diag_count = 0
        for q in qs:
            if q.get('image'):
                q['image'] = embed_image(q['image'])
                diag_count += 1
                total_imgs += 1
        embedded_banks.append({
            'id': b['id'],
            'title': b['title'],
            'tag': b.get('tag', 'Zestaw'),
            'description': b.get('description', ''),
            'count': len(qs),
            'diagramCount': diag_count,
        })
        embedded_questions[b['id']] = qs

    with open(os.path.join(ROOT, 'public/index.html'), 'r', encoding='utf-8') as f:
        html = f.read()
    with open(os.path.join(ROOT, 'public/style.css'), 'r', encoding='utf-8') as f:
        css = f.read()
    with open(os.path.join(ROOT, 'public/app.js'), 'r', encoding='utf-8') as f:
        js = f.read()

    js_standalone, count = re.subn(
        r'// /\*__API_START__\*/[\s\S]*?// /\*__API_END__\*/',
        lambda _: STANDALONE_API,
        js,
        count=1,
    )
    assert count == 1, 'Could not locate API markers in public/app.js'

    html = html.replace('Zapis: data/stats.json', 'Zapis lokalny + eksport JSON')
    html = html.replace(
        'Zapisywane automatycznie w pliku data/stats.json',
        'Zapisywane automatycznie w przeglądarce (możesz eksportować/importować JSON)',
    )

    banks_json = json.dumps(embedded_banks, ensure_ascii=False).replace('</script>', '<\\/script>')
    qs_json = json.dumps(embedded_questions, ensure_ascii=False).replace('</script>', '<\\/script>')

    html = html.replace('<link rel="stylesheet" href="style.css" />', f'<style>\n{css}\n</style>')
    html = html.replace(
        '<script src="app.js"></script>',
        f'<script>window.__EMBEDDED_BANKS__ = {banks_json};\nwindow.__EMBEDDED_BANK_QUESTIONS__ = {qs_json};</script>\n<script>\n{js_standalone}\n</script>',
    )

    for out_name in ('index.html', 'net-test-standalone.html'):
        out_path = os.path.join(ROOT, out_name)
        with open(out_path, 'w', encoding='utf-8') as f:
            f.write(html)
        size_kb = os.path.getsize(out_path) / 1024
        print(f'Built {out_name} ({size_kb:.1f} KB, {len(embedded_banks)} banks, {total_imgs} embedded diagrams)')

if __name__ == '__main__':
    main()
