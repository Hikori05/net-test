(() => {
  'use strict';

  const ACTIVE_BANK_KEY = 'net_test_active_bank_v1';

  const state = {
    banks: [],
    activeBankId: null,
    questions: [],
    stats: { version: 2, updatedAt: null, banks: {} },
    checkMode: 'instant', // 'instant' | 'exam'
    shuffleOptions: true,
    topicFilter: 'all',
    quiz: null,
    lastSummary: null,
    timerInterval: null,
  };

  const $ = (id) => document.getElementById(id);

  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function formatDuration(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function formatDate(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('pl-PL', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function showToast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => t.classList.add('hidden'), 2800);
  }

  function getActiveBank() {
    return state.banks.find((b) => b.id === state.activeBankId) || state.banks[0] || null;
  }

  function getBankStats(bankId = state.activeBankId) {
    const b = state.stats.banks && state.stats.banks[String(bankId)];
    if (!b) return { updatedAt: null, questions: {}, sessions: [] };
    return {
      updatedAt: b.updatedAt || null,
      questions: b.questions || {},
      sessions: Array.isArray(b.sessions) ? b.sessions : [],
    };
  }

  function getQStat(qid) {
    const bs = getBankStats();
    return bs.questions[String(qid)] || null;
  }

  function isWeakQuestion(qid) {
    const s = getQStat(qid);
    if (!s || s.attempts === 0) return false;
    const acc = s.correct / s.attempts;
    return s.lastResult === 'wrong' || acc < 0.7;
  }

  function difficultyScore(qid) {
    const s = getQStat(qid);
    if (!s || s.attempts === 0) return -1;
    const errorRate = s.wrong / s.attempts;
    const recentPenalty = s.lastResult === 'wrong' ? 0.35 : 0;
    return errorRate * 100 + s.wrong * 8 + recentPenalty * 100;
  }

  function arraysEqualAsSet(a, b) {
    if (a.length !== b.length) return false;
    const sa = [...a].sort();
    const sb = [...b].sort();
    return sa.every((v, i) => v === sb[i]);
  }

  // /*__API_START__*/
  const API = {
    isStandalone: false,
    async getBanks() {
      const res = await fetch('/api/banks');
      return res.json();
    },
    async getBankQuestions(bankId) {
      const res = await fetch(`/api/banks/${encodeURIComponent(bankId)}`);
      return res.json();
    },
    async getStats() {
      const res = await fetch('/api/stats');
      return res.json();
    },
    async saveAnswer(bankId, questionId, isCorrect) {
      const res = await fetch('/api/stats/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bankId, questionId, isCorrect }),
      });
      return res.ok ? res.json() : null;
    },
    async saveBatchAnswers(bankId, answers) {
      const res = await fetch('/api/stats/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bankId, answers }),
      });
      return res.ok ? res.json() : null;
    },
    async saveSession(bankId, payload) {
      const res = await fetch('/api/stats/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bankId, ...payload }),
      });
      return res.ok ? res.json() : null;
    },
    async importStats(json) {
      const res = await fetch('/api/stats/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(json),
      });
      if (!res.ok) throw new Error('Nieprawidłowy plik JSON');
      return res.json();
    },
    async resetBankStats(bankId) {
      const res = await fetch('/api/stats/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bankId }),
      });
      return res.ok ? res.json() : null;
    },
  };
  // /*__API_END__*/

  async function loadInitialData() {
    const [banks, stats] = await Promise.all([API.getBanks(), API.getStats()]);
    state.banks = banks;
    state.stats = stats;

    let savedBank = null;
    try {
      savedBank = localStorage.getItem(ACTIVE_BANK_KEY);
    } catch {}
    const initialId =
      banks.find((b) => b.id === savedBank)?.id || banks[0]?.id || null;

    renderBankSelect();
    if (initialId) {
      await selectBank(initialId, false);
    }
  }

  async function selectBank(bankId, notify = true) {
    if (state.quiz) {
      if (!confirm('Zmiana zestawu przerwie bieżący test. Kontynuować?')) {
        $('bank-select').value = state.activeBankId;
        return;
      }
      clearInterval(state.timerInterval);
      state.quiz = null;
      switchView('home');
    }

    state.activeBankId = bankId;
    state.topicFilter = 'all';
    try {
      localStorage.setItem(ACTIVE_BANK_KEY, bankId);
    } catch {}

    state.questions = await API.getBankQuestions(bankId);
    $('bank-select').value = bankId;

    const bank = getActiveBank();
    if (bank) {
      $('brand-sub').textContent = `${bank.title} · ${state.questions.length} pytań`;
      $('mode-ordered-badge').textContent = `1 → ${state.questions.length}`;
    }

    populateTopicFilter();
    renderHome();
    if ($('view-stats').classList.contains('active')) {
      renderStats();
    }
    if (notify && bank) {
      showToast(`Wybrano zestaw: ${bank.title}`);
    }
  }

  function renderBankSelect() {
    const sel = $('bank-select');
    sel.innerHTML = '';
    state.banks.forEach((b) => {
      const opt = document.createElement('option');
      opt.value = b.id;
      opt.textContent = `${b.title} (${b.count})`;
      sel.appendChild(opt);
    });
  }

  function renderBankCards() {
    const grid = $('bank-grid');
    grid.innerHTML = '';
    $('banks-count-label').textContent =
      state.banks.length === 1
        ? '1 zestaw dostępny'
        : `${state.banks.length} zestawy dostępne`;

    state.banks.forEach((b) => {
      const bs = getBankStats(b.id);
      const qVals = Object.values(bs.questions);
      const seen = qVals.filter((s) => s.attempts > 0).length;
      const attempts = qVals.reduce((acc, s) => acc + s.attempts, 0);
      const correct = qVals.reduce((acc, s) => acc + s.correct, 0);
      const accPct = attempts > 0 ? `${Math.round((correct / attempts) * 100)}%` : '—';

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `bank-card ${b.id === state.activeBankId ? 'active' : ''}`;
      card.innerHTML = `
        <div class="bank-card-top">
          <span class="bank-card-title"></span>
          <span class="tag topic-tag"></span>
        </div>
        <div class="bank-card-desc"></div>
        <div class="bank-card-meta">
          <span>${b.count} pytań${b.diagramCount ? ` · ${b.diagramCount} diagramów` : ''}</span>
          <span>Postęp: ${seen}/${b.count} · ${accPct}</span>
        </div>
      `;
      card.querySelector('.bank-card-title').textContent = b.title;
      card.querySelector('.topic-tag').textContent = b.tag || 'Zestaw';
      card.querySelector('.bank-card-desc').textContent = b.description || '';
      card.addEventListener('click', () => {
        if (b.id !== state.activeBankId) selectBank(b.id, true);
      });
      grid.appendChild(card);
    });
  }

  // Views
  function switchView(viewName) {
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    $(`view-${viewName}`).classList.add('active');
    document.querySelectorAll('.nav-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === viewName);
    });
    if (viewName === 'home') renderHome();
    if (viewName === 'stats') renderStats();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function populateTopicFilter() {
    const sel = $('topic-filter');
    const counts = {};
    for (const q of state.questions) {
      counts[q.topic] = (counts[q.topic] || 0) + 1;
    }
    const diagCount = state.questions.filter((q) => q.image).length;
    sel.innerHTML = `
      <option value="all">Wszystkie pytania (${state.questions.length})</option>
      ${diagCount > 0 ? `<option value="diagrams">Tylko z diagramami (${diagCount})</option>` : ''}
    `;
    Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .forEach(([topic, count]) => {
        const opt = document.createElement('option');
        opt.value = `topic:${topic}`;
        opt.textContent = `${topic} (${count})`;
        sel.appendChild(opt);
      });
  }

  function getFilteredPool() {
    if (state.topicFilter === 'all') return [...state.questions];
    if (state.topicFilter === 'diagrams') return state.questions.filter((q) => q.image);
    if (state.topicFilter.startsWith('topic:')) {
      const t = state.topicFilter.slice(6);
      return state.questions.filter((q) => q.topic === t);
    }
    return [...state.questions];
  }

  // HOME
  function renderHome() {
    renderBankCards();
    const totalQ = state.questions.length;
    const bs = getBankStats();
    const qStats = Object.values(bs.questions);
    const seen = qStats.filter((s) => s.attempts > 0).length;
    const totalAttempts = qStats.reduce((sum, s) => sum + s.attempts, 0);
    const totalCorrect = qStats.reduce((sum, s) => sum + s.correct, 0);
    const weakCount = state.questions.filter((q) => isWeakQuestion(q.id)).length;

    $('kpi-seen').textContent = `${seen} / ${totalQ}`;
    $('kpi-seen-sub').textContent = `${Math.round((seen / (totalQ || 1)) * 100)}% bazy`;
    $('kpi-accuracy').textContent =
      totalAttempts > 0 ? `${Math.round((totalCorrect / totalAttempts) * 100)}%` : '—';
    $('kpi-attempts').textContent = `${totalAttempts} odpowiedzi`;
    $('kpi-weak').textContent = String(weakCount);
    $('kpi-sessions').textContent = String(bs.sessions.length);

    $('weak-mode-desc').textContent =
      weakCount > 0
        ? `Masz obecnie ${weakCount} pytań z niższą skutecznością lub ostatnio błędnych. Kliknij, aby je przećwiczyć.`
        : 'Gdy pojawią się błędne odpowiedzi, ten tryb automatycznie zbierze Twoje najtrudniejsze pytania.';
  }

  // START QUIZ
  function startQuiz(mode, customPool = null, customLabel = null) {
    let pool = customPool ? [...customPool] : getFilteredPool();
    let modeLabel = customLabel || '';

    if (mode === 'random30') {
      pool = shuffle(pool).slice(0, Math.min(30, pool.length));
      modeLabel = modeLabel || `Test: ${pool.length} losowych pytań`;
    } else if (mode === 'all_ordered') {
      pool.sort((a, b) => a.id - b.id);
      modeLabel = modeLabel || `Wszystkie po kolei (${pool.length})`;
    } else if (mode === 'all_random') {
      pool = shuffle(pool);
      modeLabel = modeLabel || `Wszystkie losowo (${pool.length})`;
    } else if (mode === 'weak') {
      const weak = state.questions
        .filter((q) => isWeakQuestion(q.id))
        .sort((a, b) => difficultyScore(b.id) - difficultyScore(a.id));
      if (weak.length === 0) {
        const withAnyWrong = state.questions
          .filter((q) => (getQStat(q.id)?.wrong || 0) > 0)
          .sort((a, b) => difficultyScore(b.id) - difficultyScore(a.id));
        if (withAnyWrong.length === 0) {
          showToast('Brak trudnych pytań — najpierw rozwiąż kilka pytań!');
          return;
        }
        pool = withAnyWrong;
      } else {
        pool = weak;
      }
      modeLabel = `Powtórka trudnych (${pool.length})`;
    } else if (mode === 'retry_wrong') {
      modeLabel = `Poprawka błędnych (${pool.length})`;
    }

    if (pool.length === 0) {
      showToast('Brak pytań w wybranym zakresie.');
      return;
    }

    const items = pool.map((q) => ({
      question: q,
      options: state.shuffleOptions ? shuffle(q.options) : [...q.options],
      selected: [],
      checked: false,
      isCorrect: null,
    }));

    clearInterval(state.timerInterval);
    state.quiz = {
      bankId: state.activeBankId,
      mode,
      modeLabel,
      checkMode: state.checkMode,
      items,
      index: 0,
      startedAt: Date.now(),
      elapsedSec: 0,
    };

    $('quiz-mode-pill').textContent = modeLabel;
    $('quiz-timer').textContent = '00:00';
    state.timerInterval = setInterval(() => {
      if (!state.quiz) return;
      state.quiz.elapsedSec = Math.floor((Date.now() - state.quiz.startedAt) / 1000);
      $('quiz-timer').textContent = formatDuration(state.quiz.elapsedSec);
    }, 1000);

    switchView('quiz');
    renderQuestion();
  }

  function renderQuestion() {
    const quiz = state.quiz;
    if (!quiz) return;
    const item = quiz.items[quiz.index];
    const q = item.question;
    const total = quiz.items.length;

    $('quiz-progress-text').textContent = `Pytanie ${quiz.index + 1} / ${total}`;
    $('quiz-progress-fill').style.width = `${((quiz.index + 1) / total) * 100}%`;

    if (quiz.checkMode === 'instant') {
      const checkedCount = quiz.items.filter((it) => it.checked).length;
      const correctCount = quiz.items.filter((it) => it.isCorrect === true).length;
      $('quiz-live-score').classList.remove('hidden');
      $('quiz-live-score').textContent = `${correctCount} / ${checkedCount} poprawnych`;
    } else {
      const answeredCount = quiz.items.filter((it) => it.selected.length > 0).length;
      $('quiz-live-score').classList.remove('hidden');
      $('quiz-live-score').textContent = `Zaznaczono: ${answeredCount} / ${total}`;
    }

    $('q-number').textContent = `Pytanie #${q.id}`;
    $('q-topic').textContent = q.topic || 'Ogólne';

    const multiTag = $('q-multi-tag');
    if (q.selectCount > 1) {
      multiTag.textContent = `Wybierz ${q.selectCount} odpowiedzi`;
      multiTag.classList.remove('hidden');
    } else {
      multiTag.classList.add('hidden');
    }

    const histBadge = $('q-history-badge');
    const qs = getQStat(q.id);
    histBadge.className = 'q-history-badge';
    if (!qs || qs.attempts === 0) {
      histBadge.textContent = 'Nowe pytanie';
    } else {
      const pct = Math.round((qs.correct / qs.attempts) * 100);
      histBadge.textContent = `Historia: ${qs.correct}/${qs.attempts} (${pct}%)`;
      if (pct < 70 || qs.lastResult === 'wrong') histBadge.classList.add('weak');
      else histBadge.classList.add('strong');
    }

    $('q-text').textContent = q.text;

    const codeEl = $('q-code');
    if (q.code && q.code.length > 0) {
      codeEl.textContent = q.code.join('\n');
      codeEl.classList.remove('hidden');
    } else {
      codeEl.classList.add('hidden');
    }

    const diagWrap = $('q-diagram-wrap');
    if (q.image) {
      $('q-diagram-img').src = q.image;
      diagWrap.classList.remove('hidden');
    } else {
      diagWrap.classList.add('hidden');
    }

    const optList = $('q-options');
    optList.innerHTML = '';
    const labels = ['a', 'b', 'c', 'd', 'e', 'f'];

    item.options.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option-btn';
      const isSelected = item.selected.includes(opt.key);
      const isCorrectKey = q.correct.includes(opt.key);

      let statusSymbol = '';
      if (item.checked) {
        btn.disabled = true;
        if (isSelected && isCorrectKey) {
          btn.classList.add('correct');
          statusSymbol = '✓';
        } else if (isSelected && !isCorrectKey) {
          btn.classList.add('wrong');
          statusSymbol = '✕';
        } else if (!isSelected && isCorrectKey) {
          btn.classList.add('missed');
          statusSymbol = '✓';
        }
      } else if (isSelected) {
        btn.classList.add('selected');
      }

      btn.innerHTML = `
        <span class="option-key">${labels[idx] || idx + 1}</span>
        <span class="option-text"></span>
        <span class="option-status">${statusSymbol}</span>
      `;
      btn.querySelector('.option-text').textContent = opt.text;
      btn.addEventListener('click', () => toggleOption(opt.key));
      optList.appendChild(btn);
    });

    const expBox = $('q-explanation');
    if (item.checked) {
      expBox.classList.remove('hidden', 'is-correct', 'is-wrong');
      expBox.classList.add(item.isCorrect ? 'is-correct' : 'is-wrong');
      $('q-explanation-title').textContent = item.isCorrect
        ? '✓ Poprawna odpowiedź!'
        : '✕ Błędna odpowiedź';
      $('q-explanation-text').textContent = q.explanation || '';
    } else {
      expBox.classList.add('hidden');
    }

    $('btn-prev').disabled = quiz.index === 0;
    const isLast = quiz.index === total - 1;

    if (quiz.checkMode === 'instant') {
      if (!item.checked) {
        $('btn-check').classList.remove('hidden');
        $('btn-check').disabled = item.selected.length !== q.selectCount;
        $('btn-next').classList.add('hidden');
        $('btn-finish').classList.add('hidden');
      } else {
        $('btn-check').classList.add('hidden');
        if (isLast) {
          $('btn-next').classList.add('hidden');
          $('btn-finish').classList.remove('hidden');
        } else {
          $('btn-next').classList.remove('hidden');
          $('btn-finish').classList.add('hidden');
        }
      }
    } else {
      $('btn-check').classList.add('hidden');
      if (isLast) {
        $('btn-next').classList.add('hidden');
        $('btn-finish').classList.remove('hidden');
      } else {
        $('btn-next').classList.remove('hidden');
        $('btn-finish').classList.add('hidden');
      }
    }

    renderNavStrip();
  }

  function renderNavStrip() {
    const quiz = state.quiz;
    const strip = $('quiz-nav-strip');
    strip.innerHTML = '';
    quiz.items.forEach((it, idx) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'nav-dot';
      b.textContent = String(idx + 1);
      if (idx === quiz.index) b.classList.add('current');
      if (it.checked) {
        b.classList.add(it.isCorrect ? 'correct' : 'wrong');
      } else if (it.selected.length > 0) {
        b.classList.add('answered');
      }
      b.addEventListener('click', () => {
        quiz.index = idx;
        renderQuestion();
      });
      strip.appendChild(b);
    });
  }

  function toggleOption(key) {
    const quiz = state.quiz;
    if (!quiz) return;
    const item = quiz.items[quiz.index];
    if (item.checked) return;

    const maxSel = item.question.selectCount;
    if (maxSel === 1) {
      item.selected = [key];
    } else {
      if (item.selected.includes(key)) {
        item.selected = item.selected.filter((k) => k !== key);
      } else {
        if (item.selected.length >= maxSel) {
          item.selected = [...item.selected.slice(1), key];
        } else {
          item.selected = [...item.selected, key];
        }
      }
    }
    renderQuestion();
  }

  async function checkCurrentAnswer() {
    const quiz = state.quiz;
    if (!quiz) return;
    const item = quiz.items[quiz.index];
    if (item.checked) return;
    if (item.selected.length !== item.question.selectCount) {
      showToast(`Wybierz dokładnie ${item.question.selectCount} odpowiedzi.`);
      return;
    }
    item.checked = true;
    item.isCorrect = arraysEqualAsSet(item.selected, item.question.correct);
    renderQuestion();
    const updated = await API.saveAnswer(quiz.bankId, item.question.id, item.isCorrect);
    if (updated) state.stats = updated;
    renderQuestion();
  }

  async function finishQuiz() {
    const quiz = state.quiz;
    if (!quiz) return;
    clearInterval(state.timerInterval);

    const durationSec = Math.floor((Date.now() - quiz.startedAt) / 1000);

    const batchToSave = [];
    for (const item of quiz.items) {
      if (!item.checked) {
        item.checked = true;
        item.isCorrect =
          item.selected.length > 0 &&
          arraysEqualAsSet(item.selected, item.question.correct);
        if (item.selected.length > 0 || quiz.checkMode === 'exam') {
          batchToSave.push({
            questionId: item.question.id,
            isCorrect: item.isCorrect,
          });
        }
      }
    }

    if (batchToSave.length > 0) {
      const updated = await API.saveBatchAnswers(quiz.bankId, batchToSave);
      if (updated) state.stats = updated;
    }

    const total = quiz.items.length;
    const correct = quiz.items.filter((it) => it.isCorrect).length;
    const wrongIds = quiz.items
      .filter((it) => !it.isCorrect)
      .map((it) => it.question.id);

    const updated = await API.saveSession(quiz.bankId, {
      mode: quiz.mode,
      modeLabel: quiz.modeLabel,
      total,
      correct,
      durationSec,
      wrongIds,
    });
    if (updated) state.stats = updated;

    state.lastSummary = {
      modeLabel: quiz.modeLabel,
      items: quiz.items,
      total,
      correct,
      durationSec,
      wrongIds,
      filter: 'all',
    };
    state.quiz = null;

    renderSummary();
    switchView('summary');
  }

  function renderSummary() {
    const s = state.lastSummary;
    if (!s) return;
    const pct = Math.round((s.correct / (s.total || 1)) * 100);

    const ring = $('summary-ring');
    ring.className = 'score-ring';
    if (pct >= 80) ring.classList.add('good');
    else if (pct >= 50) ring.classList.add('mid');
    else ring.classList.add('bad');

    $('summary-pct').textContent = `${pct}%`;
    $('summary-frac').textContent = `${s.correct} / ${s.total}`;
    $('summary-title').textContent =
      pct >= 80 ? 'Świetny wynik!' : pct >= 50 ? 'Nieźle, ale warto powtórzyć!' : 'Wymaga powtórki';
    const bankTitle = getActiveBank()?.title || '';
    $('summary-meta').textContent = `${bankTitle} · ${s.modeLabel} · Czas: ${formatDuration(s.durationSec)} · Błędnych: ${s.wrongIds.length}`;

    const retryBtn = $('btn-retry-wrong');
    if (s.wrongIds.length > 0) {
      retryBtn.textContent = `Powtórz błędne pytania (${s.wrongIds.length})`;
      retryBtn.classList.remove('hidden');
    } else {
      retryBtn.classList.add('hidden');
    }

    renderSummaryReview();
  }

  function renderSummaryReview() {
    const s = state.lastSummary;
    const list = $('summary-review-list');
    list.innerHTML = '';

    const items =
      s.filter === 'wrong' ? s.items.filter((it) => !it.isCorrect) : s.items;

    if (items.length === 0) {
      list.innerHTML = '<div class="panel">Brak błędnych odpowiedzi! 🎉</div>';
      return;
    }

    items.forEach((it) => {
      const q = it.question;
      const div = document.createElement('div');
      div.className = `review-item ${it.isCorrect ? 'ok' : 'err'}`;

      const userTexts = it.selected.length
        ? it.selected
            .map((k) => q.options.find((o) => o.key === k)?.text || k)
            .join(' | ')
        : '(brak odpowiedzi)';
      const correctTexts = q.correct
        .map((k) => q.options.find((o) => o.key === k)?.text || k)
        .join(' | ');

      div.innerHTML = `
        <div class="question-tags">
          <span class="tag id-tag">#${q.id}</span>
          <span class="tag topic-tag">${q.topic || 'Ogólne'}</span>
          <span class="tag ${it.isCorrect ? 'badge-acc good' : 'badge-acc bad'}">${it.isCorrect ? 'Poprawna' : 'Błędna'}</span>
        </div>
        <div class="review-q"></div>
        ${q.image ? `<div class="diagram-wrap" style="max-width:420px;margin:10px 0"><img src="${q.image}" alt="Diagram #${q.id}" /></div>` : ''}
        <div class="review-ans"><strong>Twoja odpowiedź:</strong> <span class="u-ans"></span></div>
        ${!it.isCorrect ? '<div class="review-ans" style="color:#86efac"><strong>Poprawna odpowiedź:</strong> <span class="c-ans"></span></div>' : ''}
        <div class="review-exp"></div>
      `;
      div.querySelector('.review-q').textContent = q.text;
      div.querySelector('.u-ans').textContent = userTexts;
      if (!it.isCorrect) div.querySelector('.c-ans').textContent = correctTexts;
      div.querySelector('.review-exp').textContent = q.explanation || '';

      const diag = div.querySelector('.diagram-wrap');
      if (diag) diag.addEventListener('click', () => openLightbox(q.image));

      list.appendChild(div);
    });
  }

  // STATS VIEW
  function renderStats() {
    const bank = getActiveBank();
    const bs = getBankStats();
    $('stats-title').textContent = bank ? `Statystyki: ${bank.title}` : 'Statystyki nauki';
    const saveLabel = API.isStandalone ? 'Zapis lokalny (JSON)' : 'Plik: data/stats.json';
    $('stats-updated').textContent = bs.updatedAt
      ? `${saveLabel} · Ostatni zapis: ${formatDate(bs.updatedAt)}`
      : `${saveLabel} · Brak jeszcze zapisanych odpowiedzi w tym zestawie`;

    const topicMap = {};
    for (const q of state.questions) {
      const tName = q.topic || 'Ogólne';
      if (!topicMap[tName]) {
        topicMap[tName] = { total: 0, seen: 0, attempts: 0, correct: 0, wrong: 0 };
      }
      const t = topicMap[tName];
      t.total += 1;
      const qs = getQStat(q.id);
      if (qs && qs.attempts > 0) {
        t.seen += 1;
        t.attempts += qs.attempts;
        t.correct += qs.correct;
        t.wrong += qs.wrong;
      }
    }

    const topicGrid = $('topic-stats-grid');
    topicGrid.innerHTML = '';
    Object.entries(topicMap)
      .sort((a, b) => {
        const accA = a[1].attempts ? a[1].correct / a[1].attempts : 2;
        const accB = b[1].attempts ? b[1].correct / b[1].attempts : 2;
        return accA - accB;
      })
      .forEach(([topic, data]) => {
        const pct = data.attempts ? Math.round((data.correct / data.attempts) * 100) : null;
        const color =
          pct === null ? '#64748b' : pct < 60 ? '#ef4444' : pct < 80 ? '#f59e0b' : '#22c55e';
        const row = document.createElement('div');
        row.className = 'topic-row';
        row.title = 'Kliknij, aby przećwiczyć ten dział';
        row.innerHTML = `
          <div class="topic-row-top">
            <span>${topic}</span>
            <span style="color:${color}">${pct !== null ? pct + '%' : '—'}</span>
          </div>
          <div class="topic-bar">
            <div class="topic-bar-fill" style="width:${pct ?? 0}%;background:${color}"></div>
          </div>
          <div class="topic-row-sub">Przerobione: ${data.seen}/${data.total} · Próby: ${data.attempts} · Błędy: ${data.wrong}</div>
        `;
        row.addEventListener('click', () => {
          const qs = state.questions.filter((q) => (q.topic || 'Ogólne') === topic);
          startQuiz('all_random', qs, `Dział: ${topic} (${qs.length})`);
        });
        topicGrid.appendChild(row);
      });

    renderStatsTable();
    renderSessionsList();
  }

  function renderStatsTable() {
    const filter = $('stats-filter').value;
    const sort = $('stats-sort').value;

    let rows = state.questions.map((q) => {
      const s = getQStat(q.id) || { attempts: 0, correct: 0, wrong: 0, history: [], lastResult: null };
      const acc = s.attempts > 0 ? s.correct / s.attempts : null;
      return { q, s, acc, diff: difficultyScore(q.id) };
    });

    if (filter === 'problem') {
      rows = rows.filter((r) => r.s.wrong > 0 || isWeakQuestion(r.q.id));
    } else if (filter === 'unseen') {
      rows = rows.filter((r) => r.s.attempts === 0);
    } else if (filter === 'diagrams') {
      rows = rows.filter((r) => Boolean(r.q.image));
    }

    if (sort === 'worst') {
      rows.sort((a, b) => b.diff - a.diff || a.q.id - b.q.id);
    } else if (sort === 'wrong') {
      rows.sort((a, b) => b.s.wrong - a.s.wrong || a.q.id - b.q.id);
    } else if (sort === 'attempts') {
      rows.sort((a, b) => b.s.attempts - a.s.attempts || a.q.id - b.q.id);
    } else {
      rows.sort((a, b) => a.q.id - b.q.id);
    }

    const tbody = $('stats-table-body');
    tbody.innerHTML = '';

    if (rows.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="7" style="color:var(--muted);text-align:center;padding:24px">Brak pytań spełniających wybrany filtr.</td></tr>';
      return;
    }

    rows.forEach(({ q, s, acc }) => {
      const tr = document.createElement('tr');
      const pct = acc !== null ? Math.round(acc * 100) : null;
      const badgeCls = pct === null ? 'none' : pct < 60 ? 'bad' : pct < 80 ? 'mid' : 'good';
      const dotsHtml = (s.history || [])
        .slice(-6)
        .map((ok) => `<span class="h-dot ${ok ? 't' : 'f'}" title="${ok ? 'Poprawna' : 'Błędna'}"></span>`)
        .join('');

      tr.innerHTML = `
        <td><strong>#${q.id}</strong>${q.image ? ' 🖼️' : ''}</td>
        <td class="q-cell"></td>
        <td><span class="tag topic-tag">${q.topic || 'Ogólne'}</span></td>
        <td>${s.attempts}</td>
        <td style="color:${s.wrong > 0 ? '#fca5a5' : 'var(--muted)'};font-weight:${s.wrong > 0 ? 700 : 400}">${s.wrong}</td>
        <td><span class="badge-acc ${badgeCls}">${pct !== null ? pct + '%' : '—'}</span></td>
        <td><div class="history-dots">${dotsHtml || '—'}</div></td>
      `;
      tr.querySelector('.q-cell').textContent =
        q.text.length > 105 ? q.text.slice(0, 105) + '…' : q.text;
      tbody.appendChild(tr);
    });
  }

  function renderSessionsList() {
    const bs = getBankStats();
    const list = $('sessions-list');
    list.innerHTML = '';
    if (!bs.sessions.length) {
      list.innerHTML =
        '<div class="muted-text">Brak ukończonych testów w tym zestawie. Rozpocznij pierwszy test ze strony Start!</div>';
      return;
    }
    bs.sessions.slice(0, 20).forEach((sess) => {
      const pct = Math.round((sess.correct / (sess.total || 1)) * 100);
      const cls = pct >= 80 ? 'good' : pct >= 50 ? 'mid' : 'bad';
      const row = document.createElement('div');
      row.className = 'session-row';
      row.innerHTML = `
        <div>
          <strong>${sess.modeLabel}</strong>
          <div class="muted-text" style="font-size:12px">${formatDate(sess.date)} · Czas: ${formatDuration(sess.durationSec || 0)}</div>
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          <span>${sess.correct} / ${sess.total}</span>
          <span class="badge-acc ${cls}">${pct}%</span>
        </div>
      `;
      list.appendChild(row);
    });
  }

  function openLightbox(src) {
    $('lightbox-img').src = src;
    $('lightbox').classList.remove('hidden');
  }
  function closeLightbox() {
    $('lightbox').classList.add('hidden');
  }

  function bindEvents() {
    $('bank-select').addEventListener('change', (e) => {
      selectBank(e.target.value, true);
    });

    $('btn-brand').addEventListener('click', () => {
      if (state.quiz && !confirm('Przerwać bieżący test i wrócić do ekranu startowego?')) return;
      clearInterval(state.timerInterval);
      state.quiz = null;
      switchView('home');
    });

    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (state.quiz && !confirm('Przerwać bieżący test? Dotychczas sprawdzone odpowiedzi zostały już zapisane.')) return;
        clearInterval(state.timerInterval);
        state.quiz = null;
        switchView(btn.dataset.view);
      });
    });

    $('check-mode-toggle').addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      state.checkMode = btn.dataset.checkMode;
      $('check-mode-toggle').querySelectorAll('.seg-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
    });

    $('topic-filter').addEventListener('change', (e) => {
      state.topicFilter = e.target.value;
    });

    $('shuffle-options').addEventListener('change', (e) => {
      state.shuffleOptions = e.target.checked;
    });

    document.querySelectorAll('.mode-card').forEach((card) => {
      card.addEventListener('click', () => startQuiz(card.dataset.mode));
    });

    $('btn-prev').addEventListener('click', () => {
      if (state.quiz && state.quiz.index > 0) {
        state.quiz.index -= 1;
        renderQuestion();
      }
    });

    $('btn-check').addEventListener('click', checkCurrentAnswer);

    $('btn-next').addEventListener('click', () => {
      if (state.quiz && state.quiz.index < state.quiz.items.length - 1) {
        state.quiz.index += 1;
        renderQuestion();
      }
    });

    $('btn-finish').addEventListener('click', finishQuiz);

    $('btn-quit-quiz').addEventListener('click', () => {
      if (!state.quiz) return;
      if (confirm('Zakończyć test i przejść do podsumowania?')) {
        finishQuiz();
      }
    });

    $('q-diagram-wrap').addEventListener('click', () => {
      if (state.quiz) {
        const img = state.quiz.items[state.quiz.index].question.image;
        if (img) openLightbox(img);
      }
    });

    $('btn-retry-wrong').addEventListener('click', () => {
      if (!state.lastSummary) return;
      const wrongQs = state.lastSummary.wrongIds
        .map((id) => state.questions.find((q) => q.id === id))
        .filter(Boolean);
      startQuiz('retry_wrong', wrongQs);
    });

    $('btn-new-test').addEventListener('click', () => switchView('home'));
    $('btn-go-stats').addEventListener('click', () => switchView('stats'));

    $('review-filter').addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn || !state.lastSummary) return;
      state.lastSummary.filter = btn.dataset.rfilter;
      $('review-filter').querySelectorAll('.seg-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      renderSummaryReview();
    });

    $('stats-filter').addEventListener('change', renderStatsTable);
    $('stats-sort').addEventListener('change', renderStatsTable);
    $('btn-practice-weak-from-stats').addEventListener('click', () => startQuiz('weak'));

    $('btn-export-json').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state.stats, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `net-test-stats-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Pobrano plik stats.json (wszystkie zestawy)');
    });

    $('input-import-json').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const json = JSON.parse(text);
        state.stats = await API.importStats(json);
        renderStats();
        showToast('Zaimportowano statystyki z pliku JSON!');
      } catch (err) {
        showToast('Błąd importu: ' + err.message);
      } finally {
        e.target.value = '';
      }
    });

    $('btn-reset-stats').addEventListener('click', async () => {
      const bankTitle = getActiveBank()?.title || state.activeBankId;
      if (!confirm(`Czy na pewno wyzerować statystyki dla zestawu „${bankTitle}”?`)) return;
      const updated = await API.resetBankStats(state.activeBankId);
      if (updated) {
        state.stats = updated;
        renderStats();
        showToast(`Zresetowano statystyki zestawu: ${bankTitle}`);
      }
    });

    $('lightbox-close').addEventListener('click', closeLightbox);
    $('lightbox-x').addEventListener('click', closeLightbox);

    document.addEventListener('keydown', (e) => {
      if (!$('lightbox').classList.contains('hidden')) {
        if (e.key === 'Escape') closeLightbox();
        return;
      }
      if (!state.quiz) return;
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;

      const item = state.quiz.items[state.quiz.index];
      const num = parseInt(e.key, 10);
      if (num >= 1 && num <= item.options.length) {
        toggleOption(item.options[num - 1].key);
        return;
      }
      const letterIdx = 'abcdef'.indexOf(e.key.toLowerCase());
      if (letterIdx >= 0 && letterIdx < item.options.length) {
        toggleOption(item.options[letterIdx].key);
        return;
      }

      if (e.key === 'Enter') {
        e.preventDefault();
        if (state.quiz.checkMode === 'instant' && !item.checked) {
          if (item.selected.length === item.question.selectCount) checkCurrentAnswer();
        } else if (state.quiz.index < state.quiz.items.length - 1) {
          state.quiz.index += 1;
          renderQuestion();
        } else {
          finishQuiz();
        }
      } else if (e.key === 'ArrowRight') {
        if (state.quiz.index < state.quiz.items.length - 1) {
          state.quiz.index += 1;
          renderQuestion();
        }
      } else if (e.key === 'ArrowLeft') {
        if (state.quiz.index > 0) {
          state.quiz.index -= 1;
          renderQuestion();
        }
      }
    });
  }

  bindEvents();
  loadInitialData().catch((err) => {
    console.error(err);
    showToast('Nie udało się wczytać danych.');
  });
})();
