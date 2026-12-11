#!/usr/bin/env python3
import base64
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def main():
    with open(os.path.join(ROOT, 'data/questions.json'), 'r', encoding='utf-8') as f:
        questions = json.load(f)

    # Inline all diagram images as base64 data URIs
    for q in questions:
        if q.get('image'):
            img_path = os.path.join(ROOT, 'public', q['image'])
            with open(img_path, 'rb') as img_f:
                b64 = base64.b64encode(img_f.read()).decode('ascii')
            q['image'] = f'data:image/png;base64,{b64}'

    with open(os.path.join(ROOT, 'public/index.html'), 'r', encoding='utf-8') as f:
        html = f.read()

    with open(os.path.join(ROOT, 'public/style.css'), 'r', encoding='utf-8') as f:
        css = f.read()

    with open(os.path.join(ROOT, 'public/app.js'), 'r', encoding='utf-8') as f:
        js = f.read()

    # Replace server fetch calls with localStorage-backed adapter in standalone mode
    standalone_shim = r"""
  const STORAGE_KEY = 'net_test_stats_v1';

  function defaultLocalStats() {
    return { version: 1, updatedAt: null, questions: {}, sessions: [] };
  }

  function readLocalStats() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultLocalStats();
      const parsed = JSON.parse(raw);
      return {
        version: 1,
        updatedAt: parsed.updatedAt || null,
        questions: parsed.questions && typeof parsed.questions === 'object' ? parsed.questions : {},
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      };
    } catch {
      return defaultLocalStats();
    }
  }

  function writeLocalStats(s) {
    s.updatedAt = new Date().toISOString();
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch {}
    return s;
  }

  function recordLocalAnswer(stats, qid, isCorrect) {
    const key = String(qid);
    if (!stats.questions[key]) {
      stats.questions[key] = {
        attempts: 0, correct: 0, wrong: 0, streak: 0,
        lastResult: null, lastAnsweredAt: null, history: [],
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
"""

    # Patch API functions in app.js for standalone execution
    old_api_block = """  // API helpers
  async function loadData() {
    const [qRes, sRes] = await Promise.all([
      fetch('/api/questions'),
      fetch('/api/stats'),
    ]);
    state.questions = await qRes.json();
    state.stats = await sRes.json();
    populateTopicFilter();
    renderHome();
  }

  async function saveAnswerToServer(questionId, isCorrect) {
    try {
      const res = await fetch('/api/stats/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId, isCorrect }),
      });
      if (res.ok) state.stats = await res.json();
    } catch (err) {
      console.error('Błąd zapisu odpowiedzi:', err);
    }
  }

  async function saveBatchAnswersToServer(answers) {
    try {
      const res = await fetch('/api/stats/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers }),
      });
      if (res.ok) state.stats = await res.json();
    } catch (err) {
      console.error('Błąd zapisu serii odpowiedzi:', err);
    }
  }

  async function saveSessionToServer(payload) {
    try {
      const res = await fetch('/api/stats/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) state.stats = await res.json();
    } catch (err) {
      console.error('Błąd zapisu sesji:', err);
    }
  }"""

    new_api_block = standalone_shim + """
  async function loadData() {
    state.questions = window.__EMBEDDED_QUESTIONS__ || [];
    state.stats = readLocalStats();
    populateTopicFilter();
    renderHome();
  }

  async function saveAnswerToServer(questionId, isCorrect) {
    const stats = readLocalStats();
    recordLocalAnswer(stats, questionId, Boolean(isCorrect));
    state.stats = writeLocalStats(stats);
  }

  async function saveBatchAnswersToServer(answers) {
    const stats = readLocalStats();
    for (const item of answers) {
      recordLocalAnswer(stats, item.questionId, Boolean(item.isCorrect));
    }
    state.stats = writeLocalStats(stats);
  }

  async function saveSessionToServer(payload) {
    const stats = readLocalStats();
    stats.sessions.unshift({
      id: Date.now().toString(36),
      date: new Date().toISOString(),
      mode: payload.mode || 'unknown',
      modeLabel: payload.modeLabel || payload.mode || 'Test',
      total: Number(payload.total) || 0,
      correct: Number(payload.correct) || 0,
      durationSec: Number(payload.durationSec) || 0,
      wrongIds: Array.isArray(payload.wrongIds) ? payload.wrongIds : [],
    });
    stats.sessions = stats.sessions.slice(0, 100);
    state.stats = writeLocalStats(stats);
  }"""

    assert old_api_block in js, "Could not find API block in app.js"
    js_standalone = js.replace(old_api_block, new_api_block)

    # Also patch import/reset handlers in app.js
    old_import = """        const json = JSON.parse(text);
        const res = await fetch('/api/stats/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(json),
        });
        if (!res.ok) throw new Error('Nieprawidłowy plik JSON');
        state.stats = await res.json();
        renderStats();
        showToast('Zaimportowano statystyki do data/stats.json!');"""

    new_import = """        const json = JSON.parse(text);
        if (!json || typeof json !== 'object' || typeof json.questions !== 'object') {
          throw new Error('Nieprawidłowy plik JSON');
        }
        state.stats = writeLocalStats({
          version: 1,
          updatedAt: new Date().toISOString(),
          questions: json.questions || {},
          sessions: Array.isArray(json.sessions) ? json.sessions : [],
        });
        renderStats();
        showToast('Zaimportowano statystyki z pliku JSON!');"""

    assert old_import in js_standalone, "Could not find import block in app.js"
    js_standalone = js_standalone.replace(old_import, new_import)

    old_reset = """      if (!confirm('Czy na pewno wyzerować wszystkie statystyki w data/stats.json?')) return;
      const res = await fetch('/api/stats/reset', { method: 'POST' });
      if (res.ok) {
        state.stats = await res.json();
        renderStats();
        showToast('Statystyki zostały zresetowane.');
      }"""

    new_reset = """      if (!confirm('Czy na pewno wyzerować wszystkie zapisane statystyki?')) return;
      state.stats = writeLocalStats(defaultLocalStats());
      renderStats();
      showToast('Statystyki zostały zresetowane.');"""

    assert old_reset in js_standalone, "Could not find reset block in app.js"
    js_standalone = js_standalone.replace(old_reset, new_reset)

    # Update labels mentioning data/stats.json
    html = html.replace('Zapis: data/stats.json', 'Zapis lokalny + eksport JSON')
    html = html.replace('Zapisywane automatycznie w pliku data/stats.json', 'Zapisywane automatycznie w przeglądarce (możesz eksportować/importować JSON)')
    js_standalone = js_standalone.replace('Plik: data/stats.json', 'Zapis lokalny (JSON)')
    js_standalone = js_standalone.replace('Zapisano w data/stats.json', 'Zapisano w statystykach')

    # Embed CSS, questions JSON, and JS into one self-contained HTML file
    embedded_json = json.dumps(questions, ensure_ascii=False).replace('</script>', '<\\/script>')
    html = html.replace(
        '<link rel="stylesheet" href="style.css" />',
        f'<style>\n{css}\n</style>'
    )
    html = html.replace(
        '<script src="app.js"></script>',
        f'<script>window.__EMBEDDED_QUESTIONS__ = {embedded_json};</script>\n<script>\n{js_standalone}\n</script>'
    )

    out_path = os.path.join(ROOT, 'net-test-standalone.html')
    with open(out_path, 'w', encoding='utf-8') as f:
        f.write(html)

    size_kb = os.path.getsize(out_path) / 1024
    print(f'Built {out_path} ({size_kb:.1f} KB, {len(questions)} questions, 10 embedded diagrams)')

if __name__ == '__main__':
    main()
