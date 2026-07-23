(() => {
  "use strict";

  const data = window.ISM_DATA;
  const app = document.getElementById("app");
  const searchInput = document.getElementById("globalSearch");
  const sidebar = document.getElementById("sidebar");
  const STORAGE = {
    sessions: "ism-prep-sessions-v1",
    known: "ism-prep-known-v1",
    theme: "ism-prep-theme-v1",
    exam: "ism-prep-exam-v1",
    notes: "ism-prep-notes-v1",
  };

  const cardCategories = [
    ["all", "Все темы", 1, 128],
    ["basics", "Basics & CIA", 1, 24],
    ["policies", "Policies & concepts", 25, 54],
    ["processes", "Processes & BCM", 55, 84],
    ["iso", "ISO 27001 & risk", 85, 105],
    ["audit", "Audit & certification", 106, 128],
  ];

  let toastTimer;
  let cardState = { category: "all", filter: "all", order: [], position: 0, flipped: false };
  let examTicker;

  const escapeHtml = (value = "") => String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  const inlineMarkdown = (value) => {
    let text = escapeHtml(value);
    const code = [];
    text = text.replace(/`([^`]+)`/g, (_, content) => {
      code.push(`<code>${content}</code>`);
      return `@@CODE${code.length - 1}@@`;
    });
    text = text
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>");
    return text.replace(/@@CODE(\d+)@@/g, (_, index) => code[Number(index)]);
  };

  const markdownToHtml = (markdown) => {
    const lines = markdown.replace(/\r/g, "").split("\n");
    const output = [];
    let i = 0;
    let inCode = false;
    let code = [];

    const isTableDivider = (line) => /^\s*\|?\s*:?-{3,}/.test(line) && line.includes("|");
    const cells = (line) => line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());

    while (i < lines.length) {
      const line = lines[i];
      if (line.trim().startsWith("```")) {
        if (inCode) {
          output.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`);
          code = [];
        }
        inCode = !inCode;
        i += 1;
        continue;
      }
      if (inCode) {
        code.push(line);
        i += 1;
        continue;
      }
      if (!line.trim()) {
        i += 1;
        continue;
      }
      if (/^#{1,3}\s/.test(line)) {
        const level = line.match(/^#+/)[0].length;
        output.push(`<h${level}>${inlineMarkdown(line.replace(/^#{1,3}\s+/, ""))}</h${level}>`);
        i += 1;
        continue;
      }
      if (/^---+$/.test(line.trim())) {
        output.push("<hr>");
        i += 1;
        continue;
      }
      if (line.trim().startsWith("|") && lines[i + 1] && isTableDivider(lines[i + 1])) {
        const headers = cells(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim().startsWith("|")) {
          rows.push(cells(lines[i]));
          i += 1;
        }
        output.push(`<div class="table-wrap"><table><thead><tr>${headers.map((cell) => `<th>${inlineMarkdown(cell)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${inlineMarkdown(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
        continue;
      }
      if (/^>\s?/.test(line)) {
        const quote = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) {
          quote.push(lines[i].replace(/^>\s?/, ""));
          i += 1;
        }
        output.push(`<blockquote>${quote.map(inlineMarkdown).join("<br>")}</blockquote>`);
        continue;
      }
      if (/^\s*[-*]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*[-*]\s+/, ""));
          i += 1;
        }
        output.push(`<ul>${items.map((item) => `<li>${inlineMarkdown(item)}</li>`).join("")}</ul>`);
        continue;
      }
      if (/^\s*\d+\.\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*\d+\.\s+/, ""));
          i += 1;
        }
        output.push(`<ol>${items.map((item) => `<li>${inlineMarkdown(item)}</li>`).join("")}</ol>`);
        continue;
      }
      const paragraph = [line.trim()];
      i += 1;
      while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|>|\s*[-*]\s+|\s*\d+\.\s+|```|---+$)/.test(lines[i]) && !(lines[i].trim().startsWith("|") && lines[i + 1] && isTableDivider(lines[i + 1]))) {
        paragraph.push(lines[i].trim());
        i += 1;
      }
      output.push(`<p>${inlineMarkdown(paragraph.join(" "))}</p>`);
    }
    return output.join("\n");
  };

  const loadJson = (key, fallback) => {
    try {
      const parsed = JSON.parse(localStorage.getItem(key));
      return parsed ?? fallback;
    } catch {
      return fallback;
    }
  };

  const saveJson = (key, value) => localStorage.setItem(key, JSON.stringify(value));
  const completedSessions = () => loadJson(STORAGE.sessions, []);
  const knownCards = () => new Set(loadJson(STORAGE.known, []));

  const showToast = (message) => {
    const toast = document.getElementById("toast");
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2200);
  };

  const updateSidebarProgress = () => {
    const completed = completedSessions().length;
    const percent = Math.round((completed / data.sessions.length) * 100);
    document.getElementById("sidebarProgressText").textContent = `${percent}%`;
    document.getElementById("sidebarProgressBar").style.width = `${percent}%`;
    document.getElementById("sidebarProgressDetail").textContent = `${completed} из ${data.sessions.length} сессий`;
  };

  const getDaysRemaining = () => {
    const delta = new Date(data.exam.date).getTime() - Date.now();
    return Math.max(0, Math.ceil(delta / 86400000));
  };

  const pageHeader = (eyebrow, title, description, action = "") => `
    <header class="page-header">
      <div><p class="eyebrow">${escapeHtml(eyebrow)}</p><h1>${escapeHtml(title)}</h1><p class="lede">${escapeHtml(description)}</p></div>
      ${action}
    </header>`;

  const renderHome = () => {
    const completed = completedSessions();
    const known = knownCards().size;
    const percent = Math.round((completed.length / data.sessions.length) * 100);
    app.innerHTML = `
      <section class="hero">
        <div class="hero-main">
          <p class="eyebrow">Information Security Management</p>
          <h1>Подготовка без хаоса.</h1>
          <p>Русские объяснения, английские термины, 128 карточек, кейсы и полноценный mock exam — всё в одном месте и полностью офлайн.</p>
          <div class="hero-actions">
            <a class="button" href="#materials/theory">Продолжить теорию →</a>
            <a class="button secondary" href="#flashcards">Повторить карточки</a>
          </div>
        </div>
        <aside class="countdown-card">
          <div><p class="eyebrow">До экзамена</p><div class="big-number">${getDaysRemaining()} <span>дней</span></div></div>
          <div class="exam-meta">
            <div><span>Дата</span><strong>24.07.2026</strong></div>
            <div><span>Время</span><strong>08:30–10:00</strong></div>
            <div><span>Аудитория</span><strong>${data.exam.location}</strong></div>
            <div><span>Материалы</span><strong>No aids</strong></div>
          </div>
        </aside>
      </section>

      <section class="stats-grid" aria-label="Прогресс">
        <div class="stat-card"><span>План подготовки</span><strong>${percent}%</strong><small>${completed.length} из 6 сессий завершено</small></div>
        <div class="stat-card"><span>Карточки</span><strong>${known}/128</strong><small>отмечено «знаю»</small></div>
        <div class="stat-card"><span>Mock exam</span><strong>90 min</strong><small>100 points · English</small></div>
      </section>

      <div class="section-head"><div><h2>План на шесть сессий</h2><p>Отмечай выполненное — прогресс сохранится в браузере.</p></div><a href="#materials/plan">Открыть подробный план →</a></div>
      <section class="sessions">
        ${data.sessions.map((session) => `
          <div class="session-item ${completed.includes(session.id) ? "completed" : ""}">
            <input id="session-${session.id}" type="checkbox" data-session="${session.id}" ${completed.includes(session.id) ? "checked" : ""}>
            <label for="session-${session.id}"><strong>${escapeHtml(session.title)}</strong><small>${escapeHtml(session.subtitle)}</small></label>
            <span class="duration">${escapeHtml(session.duration)}</span>
          </div>`).join("")}
      </section>

      <div class="section-head"><div><h2>Быстрый доступ</h2><p>Главное для активного повторения.</p></div></div>
      <section class="quick-grid">
        <a class="resource-card" href="#materials/glossary"><span class="resource-icon">Aa</span><h3>Glossary</h3><p>Сокращения, расшифровка на английском и объяснение по-русски.</p></a>
        <a class="resource-card" href="#materials/cases"><span class="resource-icon">→</span><h3>12 кейсов</h3><p>От CIA и PDCA до audit findings и certification.</p></a>
        <a class="resource-card" href="#exam"><span class="resource-icon">90</span><h3>Mock exam</h3><p>Таймер, English questions, заметки и отдельный marking guide.</p></a>
      </section>`;

    app.querySelectorAll("[data-session]").forEach((checkbox) => {
      checkbox.addEventListener("change", () => {
        const set = new Set(completedSessions());
        const id = Number(checkbox.dataset.session);
        checkbox.checked ? set.add(id) : set.delete(id);
        saveJson(STORAGE.sessions, [...set].sort((a, b) => a - b));
        updateSidebarProgress();
        renderHome();
      });
    });
  };

  const openDocument = (docId) => {
    const document = data.documents.find((item) => item.id === docId) || data.documents[0];
    app.innerHTML = `
      ${pageHeader("Библиотека", "Материалы", "Все конспекты встроены в сайт и открываются без сервера.")}
      <div class="materials-layout">
        <nav class="document-list" aria-label="Список материалов">
          ${data.documents.map((doc) => `<button class="doc-button ${doc.id === document.id ? "active" : ""}" type="button" data-doc="${doc.id}">${escapeHtml(doc.title)}</button>`).join("")}
        </nav>
        <article class="article-shell">
          <div class="article-toolbar">
            <a class="button secondary" href="../${encodeURI(document.filename)}" target="_blank">Открыть исходник ↗</a>
            <button class="button secondary" id="printDocument" type="button">Печать</button>
          </div>
          <div class="markdown-body">${markdownToHtml(document.markdown)}</div>
        </article>
      </div>`;
    app.querySelectorAll("[data-doc]").forEach((button) => button.addEventListener("click", () => {
      location.hash = `materials/${button.dataset.doc}`;
    }));
    document.getElementById("printDocument").addEventListener("click", () => window.print());
  };

  const getCardPool = () => {
    const category = cardCategories.find(([id]) => id === cardState.category) || cardCategories[0];
    const known = knownCards();
    return data.flashcards.filter((card) => {
      const inCategory = card.id >= category[2] && card.id <= category[3];
      if (!inCategory) return false;
      if (cardState.filter === "known") return known.has(card.id);
      if (cardState.filter === "review") return !known.has(card.id);
      return true;
    });
  };

  const rebuildCardOrder = (shuffle = false) => {
    cardState.order = getCardPool().map((card) => card.id);
    if (shuffle) {
      for (let i = cardState.order.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [cardState.order[i], cardState.order[j]] = [cardState.order[j], cardState.order[i]];
      }
    }
    cardState.position = 0;
    cardState.flipped = false;
  };

  const renderFlashcards = () => {
    if (!cardState.order.length) rebuildCardOrder(false);
    const known = knownCards();
    const currentId = cardState.order[cardState.position];
    const card = data.flashcards.find((item) => item.id === currentId);
    app.innerHTML = `
      ${pageHeader("Active recall", "Карточки", "Нажми на карточку или Space, чтобы увидеть ответ. Стрелки переключают карточки.")}
      <div class="flashcard-toolbar">
        <select class="select" id="cardCategory" aria-label="Тема карточек">
          ${cardCategories.map(([id, label]) => `<option value="${id}" ${cardState.category === id ? "selected" : ""}>${escapeHtml(label)}</option>`).join("")}
        </select>
        <div class="chips" aria-label="Статус карточек">
          <button class="chip" data-filter="all" aria-pressed="${cardState.filter === "all"}">Все</button>
          <button class="chip" data-filter="review" aria-pressed="${cardState.filter === "review"}">Повторить</button>
          <button class="chip" data-filter="known" aria-pressed="${cardState.filter === "known"}">Знаю</button>
        </div>
        <button class="button secondary" id="shuffleCards" type="button">⇄ Перемешать</button>
      </div>
      ${card ? `
        <section class="flashcard-stage">
          <div class="flashcard-progress"><span>Карточка ${cardState.position + 1} из ${cardState.order.length}</span><span>${known.size}/128 изучено</span></div>
          <div class="progress-track"><span style="width:${((cardState.position + 1) / cardState.order.length) * 100}%"></span></div>
          <div class="flashcard ${cardState.flipped ? "flipped" : ""}" id="flashcard" role="button" aria-label="Перевернуть карточку">
            <div class="flashcard-inner">
              <div class="flashcard-face front"><small>QUESTION · #${card.id}</small><p>${escapeHtml(card.question)}</p></div>
              <div class="flashcard-face back"><small>ANSWER · #${card.id}</small><p>${escapeHtml(card.answer)}</p></div>
            </div>
          </div>
          <div class="flashcard-actions">
            <button class="button secondary" id="markReview" type="button">← Повторить</button>
            <button class="button secondary" id="flipCard" type="button">Показать ответ</button>
            <button class="button" id="markKnown" type="button">Знаю →</button>
          </div>
          <p class="keyboard-hint">Space — ответ · ←/→ — навигация · 1 — повторить · 2 — знаю</p>
        </section>` : `<div class="empty-state"><h2>В этой выборке пока нет карточек</h2><p>Измени фильтр или отметь несколько карточек.</p></div>`}`;

    document.getElementById("cardCategory").addEventListener("change", (event) => {
      cardState.category = event.target.value;
      rebuildCardOrder(false);
      renderFlashcards();
    });
    app.querySelectorAll("[data-filter]").forEach((button) => button.addEventListener("click", () => {
      cardState.filter = button.dataset.filter;
      rebuildCardOrder(false);
      renderFlashcards();
    }));
    document.getElementById("shuffleCards").addEventListener("click", () => {
      rebuildCardOrder(true);
      renderFlashcards();
      showToast("Карточки перемешаны");
    });
    if (!card) return;
    const flip = () => { cardState.flipped = !cardState.flipped; renderFlashcards(); };
    document.getElementById("flashcard").addEventListener("click", flip);
    document.getElementById("flipCard").addEventListener("click", flip);
    document.getElementById("markKnown").addEventListener("click", () => setCardKnowledge(card.id, true));
    document.getElementById("markReview").addEventListener("click", () => setCardKnowledge(card.id, false));
  };

  const moveCard = (delta) => {
    if (!cardState.order.length) return;
    cardState.position = (cardState.position + delta + cardState.order.length) % cardState.order.length;
    cardState.flipped = false;
    renderFlashcards();
  };

  const setCardKnowledge = (id, value) => {
    const known = knownCards();
    value ? known.add(id) : known.delete(id);
    saveJson(STORAGE.known, [...known].sort((a, b) => a - b));
    updateSidebarProgress();
    if (cardState.filter !== "all") rebuildCardOrder(false);
    else cardState.position = Math.min(cardState.position + 1, cardState.order.length - 1);
    cardState.flipped = false;
    renderFlashcards();
    showToast(value ? "Отмечено: знаю" : "Оставлено на повторение");
  };

  const getExamState = () => loadJson(STORAGE.exam, { remaining: data.exam.durationMinutes * 60, running: false, endAt: null });
  const saveExamState = (state) => saveJson(STORAGE.exam, state);

  const examRemaining = (state) => {
    if (!state.running || !state.endAt) return state.remaining;
    return Math.max(0, Math.ceil((state.endAt - Date.now()) / 1000));
  };

  const formatTime = (seconds) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

  const updateTimerDisplay = () => {
    const display = document.getElementById("timerDisplay");
    if (!display) return;
    const state = getExamState();
    const remaining = examRemaining(state);
    display.textContent = formatTime(remaining);
    if (state.running && remaining <= 0) {
      saveExamState({ remaining: 0, running: false, endAt: null });
      clearInterval(examTicker);
      showToast("Время mock exam закончилось");
      renderExam();
    }
  };

  const startExamTicker = () => {
    clearInterval(examTicker);
    updateTimerDisplay();
    if (getExamState().running) examTicker = setInterval(updateTimerDisplay, 500);
  };

  const renderExam = () => {
    const state = getExamState();
    const notes = localStorage.getItem(STORAGE.notes) || "";
    const mock = data.documents.find((doc) => doc.id === "mock");
    const answers = data.documents.find((doc) => doc.id === "answers");
    app.innerHTML = `
      ${pageHeader("90 minutes · 100 points", "Mock exam", "Пиши ответы на английском. Сначала закончи экзамен, затем открой marking guide.", '<a class="button secondary" href="../07_MOCK_EXAM_EN.pdf" target="_blank">PDF ↗</a>')}
      <div class="exam-layout">
        <article class="exam-paper">
          <div class="markdown-body">${markdownToHtml(mock.markdown)}</div>
          <div id="answerContainer"></div>
        </article>
        <aside class="exam-panel">
          <section class="timer-card">
            <p class="eyebrow">Exam timer</p>
            <div class="timer-display" id="timerDisplay">${formatTime(examRemaining(state))}</div>
            <div class="timer-actions">
              <button class="button" id="toggleTimer" type="button">${state.running ? "Пауза" : state.remaining < data.exam.durationMinutes * 60 ? "Продолжить" : "Начать"}</button>
              <button class="button secondary" id="resetTimer" type="button">Сброс</button>
            </div>
          </section>
          <section class="panel">
            <h3>Черновик</h3>
            <textarea class="notes-area" id="examNotes" placeholder="Ключевые слова, вопросы для проверки…">${escapeHtml(notes)}</textarea>
            <small>Сохраняется автоматически в этом браузере.</small>
          </section>
          <button class="button secondary" id="showAnswers" type="button">Показать marking guide</button>
        </aside>
      </div>`;

    document.getElementById("toggleTimer").addEventListener("click", () => {
      const current = getExamState();
      if (current.running) {
        saveExamState({ remaining: examRemaining(current), running: false, endAt: null });
      } else if (current.remaining > 0) {
        saveExamState({ remaining: current.remaining, running: true, endAt: Date.now() + current.remaining * 1000 });
      }
      renderExam();
    });
    document.getElementById("resetTimer").addEventListener("click", () => {
      if (confirm("Сбросить таймер до 90:00?")) {
        saveExamState({ remaining: data.exam.durationMinutes * 60, running: false, endAt: null });
        renderExam();
      }
    });
    document.getElementById("examNotes").addEventListener("input", (event) => localStorage.setItem(STORAGE.notes, event.target.value));
    document.getElementById("showAnswers").addEventListener("click", () => {
      const container = document.getElementById("answerContainer");
      if (container.innerHTML) {
        container.innerHTML = "";
        document.getElementById("showAnswers").textContent = "Показать marking guide";
      } else {
        container.innerHTML = `<section class="answer-panel markdown-body">${markdownToHtml(answers.markdown)}</section>`;
        document.getElementById("showAnswers").textContent = "Скрыть marking guide";
        container.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
    startExamTicker();
  };

  const formatBytes = (bytes) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1048576) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / 1048576).toFixed(1)} MB`;
  };

  const renderFiles = () => {
    const groups = [...new Set(data.files.map((file) => file.group))];
    app.innerHTML = `
      ${pageHeader("Offline library", "Все файлы", "Подготовленные материалы и исходные PDF открываются напрямую из папки курса.")}
      <div class="file-groups">
        ${groups.map((group) => `
          <section>
            <div class="section-head"><h2>${escapeHtml(group)}</h2><p>${data.files.filter((file) => file.group === group).length} файлов</p></div>
            <div class="file-list">
              ${data.files.filter((file) => file.group === group).map((file) => `
                <div class="file-row">
                  <span class="file-type">${escapeHtml(file.type)}</span>
                  <div><strong>${escapeHtml(file.name)}</strong><small>${formatBytes(file.size)}</small></div>
                  <a class="button secondary" href="${escapeHtml(file.href)}" target="_blank" rel="noopener">Открыть ↗</a>
                </div>`).join("")}
            </div>
          </section>`).join("")}
      </div>`;
  };

  const stripMarkdown = (text) => text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*`|_\[\]()\-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const excerpt = (text, query) => {
    const plain = stripMarkdown(text);
    const index = plain.toLocaleLowerCase("ru").indexOf(query.toLocaleLowerCase("ru"));
    const start = Math.max(0, index - 75);
    const snippet = plain.slice(start, start + 210);
    const safe = escapeHtml(`${start > 0 ? "…" : ""}${snippet}${start + 210 < plain.length ? "…" : ""}`);
    return safe.replace(new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig"), "<mark>$1</mark>");
  };

  const renderSearch = (query) => {
    const q = query.trim();
    const docs = q.length >= 2 ? data.documents.filter((doc) => doc.markdown.toLocaleLowerCase("ru").includes(q.toLocaleLowerCase("ru"))) : [];
    const cards = q.length >= 2 ? data.flashcards.filter((card) => `${card.question} ${card.answer}`.toLocaleLowerCase("ru").includes(q.toLocaleLowerCase("ru"))).slice(0, 30) : [];
    app.innerHTML = `
      ${pageHeader("Global search", `Поиск: “${q}”`, `${docs.length} материалов · ${cards.length} карточек${cards.length === 30 ? "+" : ""}`)}
      ${!docs.length && !cards.length ? '<div class="empty-state"><h2>Ничего не найдено</h2><p>Попробуй английский термин, сокращение или русское объяснение.</p></div>' : `
        <section class="search-results">
          ${docs.map((doc) => `<article class="search-result" data-search-doc="${doc.id}"><span>Материал</span><h3>${escapeHtml(doc.title)}</h3><p>${excerpt(doc.markdown, q)}</p></article>`).join("")}
          ${cards.map((card) => `<article class="search-result" data-search-card="${card.id}"><span>Карточка #${card.id}</span><h3>${excerpt(card.question, q)}</h3><p>${excerpt(card.answer, q)}</p></article>`).join("")}
        </section>`}`;
    app.querySelectorAll("[data-search-doc]").forEach((result) => result.addEventListener("click", () => { location.hash = `materials/${result.dataset.searchDoc}`; }));
    app.querySelectorAll("[data-search-card]").forEach((result) => result.addEventListener("click", () => {
      cardState.category = "all";
      cardState.filter = "all";
      cardState.order = data.flashcards.map((card) => card.id);
      cardState.position = cardState.order.indexOf(Number(result.dataset.searchCard));
      cardState.flipped = false;
      location.hash = "flashcards";
    }));
  };

  const setActiveNav = (route) => {
    document.querySelectorAll("[data-route]").forEach((link) => link.classList.toggle("active", link.dataset.route === route));
  };

  const route = () => {
    clearInterval(examTicker);
    const hash = location.hash.replace(/^#/, "") || "home";
    const [name, detail] = hash.split("/");
    searchInput.value = name === "search" ? decodeURIComponent(detail || "") : "";
    setActiveNav(name === "search" ? "" : name);
    sidebar.classList.remove("open");
    if (name === "materials") openDocument(detail || "readme");
    else if (name === "flashcards") renderFlashcards();
    else if (name === "exam") renderExam();
    else if (name === "files") renderFiles();
    else if (name === "search") renderSearch(decodeURIComponent(detail || ""));
    else renderHome();
    window.scrollTo({ top: 0, behavior: "instant" });
    app.focus({ preventScroll: true });
  };

  const initialTheme = localStorage.getItem(STORAGE.theme) || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.documentElement.dataset.theme = initialTheme;
  document.getElementById("themeToggle").addEventListener("click", () => {
    const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(STORAGE.theme, theme);
  });
  document.getElementById("menuToggle").addEventListener("click", () => sidebar.classList.toggle("open"));
  document.getElementById("resetProgress").addEventListener("click", () => {
    if (!confirm("Сбросить выполненные сессии, карточки, таймер и заметки?")) return;
    Object.values(STORAGE).forEach((key) => localStorage.removeItem(key));
    document.documentElement.dataset.theme = "light";
    cardState = { category: "all", filter: "all", order: [], position: 0, flipped: false };
    updateSidebarProgress();
    route();
    showToast("Прогресс сброшен");
  });

  searchInput.addEventListener("input", () => {
    const query = searchInput.value.trim();
    if (query.length >= 2) location.hash = `search/${encodeURIComponent(query)}`;
  });
  document.addEventListener("keydown", (event) => {
    const isTyping = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      searchInput.focus();
      searchInput.select();
      return;
    }
    if (location.hash.replace("#", "") !== "flashcards" || isTyping) return;
    if (event.code === "Space") { event.preventDefault(); cardState.flipped = !cardState.flipped; renderFlashcards(); }
    else if (event.key === "ArrowRight") moveCard(1);
    else if (event.key === "ArrowLeft") moveCard(-1);
    else if (event.key === "1" && cardState.order[cardState.position]) setCardKnowledge(cardState.order[cardState.position], false);
    else if (event.key === "2" && cardState.order[cardState.position]) setCardKnowledge(cardState.order[cardState.position], true);
  });

  window.addEventListener("hashchange", route);
  updateSidebarProgress();
  route();
})();
