/* ═══════════════════════════════════════════════════════════
   SIMULADO AETR — Application Logic
   ═══════════════════════════════════════════════════════════ */

// ── STATE ─────────────────────────────────────────────────────
const state = {
  questions: [],         // Full question list for this session
  current: 0,            // Current question index
  answered: false,       // Has current question been answered?
  log: [],               // { id, area, difficulty, correct, selectedLetter, correctLetter }
  mode: 'completo',
  apiKey: localStorage.getItem('AETR_GEMINI_KEY') || '',
  chatMessages: []
};

// ── AREA METADATA ─────────────────────────────────────────────
const AREAS = {
  linguagens: { label: 'Linguagens & Códigos',   emoji: '📖', color: '#4f8cff' },
  humanas:    { label: 'Ciências Humanas',        emoji: '🌍', color: '#f97316' },
  natureza:   { label: 'Ciências da Natureza',   emoji: '🔬', color: '#22d3a4' },
  matematica: { label: 'Matemática',             emoji: '📐', color: '#a855f7' },
};

// ── EXPLANATIONS BANK ─────────────────────────────────────────
// Generic explanations per area for pedagogical feedback
const AREA_EXPLANATIONS = {
  linguagens: [
    'Questões de Linguagens exploram interpretação de texto, recursos estilísticos, intertextualidade e variação linguística. Leia o texto base com atenção aos mecanismos de coesão e coerência.',
    'Fique atento ao tom e à intencionalidade do autor: ironia, humor, crítica social e figuras de linguagem são recorrentes no ENEM.',
    'Textos multimodais (imagens, charges, quadrinhos) exigem leitura integrada: observe legenda, cor, composição e contexto.',
    'Em questões de língua estrangeira, o foco é na compreensão global do texto, não na tradução literal de palavras.',
  ],
  humanas: [
    'Ciências Humanas integra História, Geografia, Filosofia e Sociologia. Busque compreender os processos históricos em seu contexto socioeconômico.',
    'Questões de Geografia geralmente relacionam espaço, poder e economia. Analise mapas, gráficos e tabelas como fontes de informação.',
    'Em Filosofia e Sociologia, identifique o conceito central e o pensador associado. O ENEM valoriza a aplicação dos conceitos ao cotidiano.',
    'Relacione os conteúdos históricos com o presente: as questões do ENEM frequentemente pedem essa transposição temporal.',
  ],
  natureza: [
    'Ciências da Natureza inclui Biologia, Química e Física. As questões costumam apresentar situações-problema do cotidiano que exigem aplicação de conceitos científicos.',
    'Em Biologia, o foco recente do ENEM é ecologia, genética e biotecnologia. Relacione sempre o conteúdo com impactos ambientais e sociais.',
    'Questões de Química frequentemente envolvem reações, propriedades de substâncias e transformações energéticas em contextos industriais ou ambientais.',
    'Em Física, identifique as grandezas envolvidas e as leis aplicáveis. Muitas questões usam dados numéricos — leia atentamente as unidades.',
  ],
  matematica: [
    'Matemática no ENEM valoriza a resolução de problemas contextualizados. Leia o enunciado com cuidado para identificar o que está sendo pedido antes de calcular.',
    'Funções, estatística, probabilidade e geometria são os temas mais frequentes. Revise as fórmulas essenciais e pratique a interpretação gráfica.',
    'Muitas questões de Matemática podem ser resolvidas por estimativa ou eliminação de alternativas, mesmo sem calcular tudo.',
    'Atenção às grandezas e unidades de medida! Converter unidades erroneamente é uma das principais fontes de erro no ENEM.',
  ],
};

function getAreaExplanation(area) {
  const pool = AREA_EXPLANATIONS[area] || AREA_EXPLANATIONS.linguagens;
  return pool[Math.floor(Math.random() * pool.length)];
}

// ── SCREEN MANAGEMENT ─────────────────────────────────────────
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const el = document.getElementById(id);
  if (el) {
    el.classList.add('active');
    window.scrollTo(0, 0);
  }
}

// ── HOME ──────────────────────────────────────────────────────
async function initHome() {
  const keyInput = document.getElementById('api-key-input');
  if (keyInput && state.apiKey) keyInput.value = state.apiKey;
  
  try {
    const res = await fetch('/api/stats');
    const stats = await res.json();
    const el = document.getElementById('stat-total');
    if (el) el.textContent = stats.total.toLocaleString('pt-BR');
  } catch(e) {
    console.warn('Could not load stats:', e);
  }
}

function saveApiKey(val) {
  state.apiKey = val.trim();
  if (state.apiKey) {
    localStorage.setItem('AETR_GEMINI_KEY', state.apiKey);
  } else {
    localStorage.removeItem('AETR_GEMINI_KEY');
  }
}

function goHome() {
  closeModal();
  state.questions = [];
  state.current = 0;
  state.answered = false;
  state.log = [];
  showScreen('screen-home');
}

function showSimuladoConfig() {
  showScreen('screen-config-completo');
}

function showRapidaConfig() {
  showScreen('screen-config-rapida');
}

// ── START SIMULADO ─────────────────────────────────────────────
async function startSimuladoCompleto() {
  state.mode = 'completo';
  await loadAndStart('/api/simulado?mode=completo');
}

async function startRodadaRapida() {
  state.mode = 'rapido';
  const area = document.querySelector('input[name="area"]:checked')?.value || 'all';
  const count = document.getElementById('count-slider')?.value || 10;
  await loadAndStart(`/api/simulado?mode=rapido&area=${area}&count=${count}`);
}

async function loadAndStart(url) {
  showScreen('screen-loading');
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Falha ao carregar questões');
    const data = await res.json();
    if (!data.questions || data.questions.length === 0) {
      alert('Nenhuma questão encontrada para esses critérios.');
      goHome();
      return;
    }
    state.questions = data.questions;
    state.current = 0;
    state.log = [];
    // Small delay for loading animation
    await new Promise(r => setTimeout(r, 800));
    showScreen('screen-question');
    renderQuestion();
  } catch(e) {
    console.error(e);
    alert('Erro ao carregar questões: ' + e.message);
    goHome();
  }
}

// ── QUESTION RENDERING ─────────────────────────────────────────
function renderQuestion() {
  const q = state.questions[state.current];
  if (!q) { showResults(); return; }
  state.answered = false;

  // Progress
  const total = state.questions.length;
  const cur = state.current + 1;
  const pct = ((cur - 1) / total) * 100;
  document.getElementById('progress-fill').style.width = pct + '%';
  document.getElementById('progress-label').textContent = `${state.current} / ${total}`;

  // Score
  const correct = state.log.filter(l => l.correct).length;
  const wrong = state.log.filter(l => !l.correct).length;
  document.getElementById('score-display').textContent = `✓ ${correct}`;
  document.getElementById('wrong-display').textContent = `✗ ${wrong}`;

  // Area banner
  const area = AREAS[q.area] || AREAS.linguagens;
  const banner = document.getElementById('area-banner');
  banner.innerHTML = `<span>${area.emoji}</span><span>${area.label}</span>`;
  banner.style.color = area.color;
  banner.style.borderBottom = `1px solid ${area.color}22`;
  banner.style.background = area.color + '08';

  // Source tag
  document.getElementById('q-source-tag').textContent =
    `QUESTÃO ${q.number} – FONTE: ENEM ${q.year}`;

  // Difficulty badge on source tag
  const sourceEl = document.getElementById('q-source-tag');
  const diffMap = { facil: '🟢 Fácil', medio: '🟡 Média', dificil: '🔴 Difícil' };
  const diffClass = { facil: 'diff-facil', medio: 'diff-medio', dificil: 'diff-dificil' };
  sourceEl.innerHTML = `
    QUESTÃO ${q.number} – FONTE: ENEM ${q.year}
    <span class="diff-badge ${diffClass[q.difficulty] || ''}" style="margin-left:12px">
      ${diffMap[q.difficulty] || ''}
    </span>
  `;

  // Content
  const contentEl = document.getElementById('q-content');
  contentEl.innerHTML = renderContent(q.content);

  // Alternatives
  const altsEl = document.getElementById('q-alternatives');
  altsEl.innerHTML = '';
  q.alternatives.forEach(alt => {
    const btn = document.createElement('button');
    btn.className = 'alt-btn';
    btn.id = `alt-${alt.letter}`;
    btn.onclick = () => handleAnswer(alt.letter, q.correctAnswer, q);
    btn.innerHTML = `
      <span class="alt-letter">${alt.letter}</span>
      <span class="alt-text">${renderContentInline(alt.content)}</span>
    `;
    altsEl.appendChild(btn);
  });

  // Hide feedback
  const fb = document.getElementById('q-feedback');
  fb.style.display = 'none';

  // Animate card
  const card = document.getElementById('q-card');
  card.style.animation = 'none';
  void card.offsetWidth;
  card.style.animation = 'cardIn 0.35s cubic-bezier(0.4,0,0.2,1)';
}

// ── CONTENT RENDERING ──────────────────────────────────────────
function renderContent(contentArray) {
  if (!contentArray || !contentArray.length) return '';

  // Group consecutive text items into paragraphs.
  // A new paragraph starts when:
  //  - item is an image
  //  - font changes from/to bold
  //  - font_size changes by more than 1.5pt compared to previous
  const groups = [];
  let currentGroup = [];
  let prevSize = null;
  let prevBold = null;

  for (const item of contentArray) {
    if (item.type === 'image') {
      if (currentGroup.length) { groups.push({ type: 'para', items: currentGroup }); currentGroup = []; }
      groups.push({ type: 'image', item });
      prevSize = null; prevBold = null;
      continue;
    }
    if (item.type !== 'text' || !item.content) continue;

    const size = item.font_size || 10;
    const bold = item.font_style === 'bold';
    const isSmall = size < 9;

    // Break into a new paragraph on style change
    const sizeChanged = prevSize !== null && Math.abs(size - prevSize) > 1.5;
    const boldChanged = prevBold !== null && bold !== prevBold;

    if (currentGroup.length && (sizeChanged || boldChanged)) {
      groups.push({ type: 'para', items: currentGroup });
      currentGroup = [];
    }
    currentGroup.push(item);
    prevSize = size;
    prevBold = bold;
  }
  if (currentGroup.length) groups.push({ type: 'para', items: currentGroup });

  // Render groups
  let html = '';
  for (const g of groups) {
    if (g.type === 'image') {
      const encodedPath = encodeURIComponent(g.item.content);
      html += `
        <div class="content-image-wrap">
          <img src="/img?path=${encodedPath}"
               alt="Imagem da questão"
               onerror="this.style.display='none'; this.nextElementSibling.style.display='block'"/>
          <p class="img-error">[Imagem não disponível]</p>
        </div>
      `;
    } else {
      // Determine paragraph class
      const first = g.items[0];
      const size = first.font_size || 10;
      const bold = first.font_style === 'bold';
      const isSmall = size < 9;
      const isCitation = isSmall;

      let paraClass = 'q-para';
      if (bold) paraClass += ' q-para-bold';
      if (isCitation) paraClass += ' q-para-cite';

      // Join all text in this group
      let inner = '';
      for (const it of g.items) {
        const escaped = escapeHtml(it.content || '');
        if (it.font_style === 'bold') inner += `<strong>${escaped}</strong>`;
        else if (it.font_style === 'italic') inner += `<em>${escaped}</em>`;
        else inner += escaped;
        // Add a thin space between segments if not ending with space/newline
        if (inner.length && !inner.endsWith(' ') && !inner.endsWith('\n')) inner += ' ';
      }
      html += `<p class="${paraClass}">${inner.trim()}</p>`;
    }
  }
  return html;
}

function renderContentInline(contentArray) {
  if (!contentArray || !contentArray.length) return '';
  let text = '';
  for (const item of contentArray) {
    if (item.type === 'text' && item.content) {
      const isBold = item.font_style === 'bold';
      const escaped = escapeHtml(item.content);
      text += isBold ? `<strong>${escaped}</strong> ` : `${escaped} `;
    } else if (item.type === 'image') {
      const encodedPath = encodeURIComponent(item.content);
      text += `<img src="/img?path=${encodedPath}" alt="" style="max-height:70px; vertical-align:middle; border-radius:4px; margin: 0 6px; background:white; padding:3px;"/>`;
    }
  }
  return text.trim();
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ── ANSWER HANDLING ────────────────────────────────────────────
function handleAnswer(selected, correct, q) {
  if (state.answered) return;
  state.answered = true;

  const isCorrect = selected === correct;

  // Log entry
  state.log.push({
    id: q.id,
    area: q.area,
    difficulty: q.difficulty,
    correct: isCorrect,
    selectedLetter: selected,
    correctLetter: correct,
    question: q,
  });

  // Visual feedback on alternatives
  const allBtns = document.querySelectorAll('.alt-btn');
  allBtns.forEach(btn => {
    btn.disabled = true;
    const letter = btn.id.replace('alt-', '');
    if (letter === selected && !isCorrect) btn.classList.add('incorrect');
    if (letter === correct && !isCorrect) btn.classList.add('revealed-correct');
    if (letter === selected && isCorrect) btn.classList.add('correct');
  });

  // Show feedback panel
  showFeedback(isCorrect, selected, correct, q);
}

function showFeedback(isCorrect, selected, correct, q) {
  const fb = document.getElementById('q-feedback');
  const header = document.getElementById('feedback-header');
  const body = document.getElementById('feedback-body');
  const assist = document.getElementById('feedback-assist');
  const actions = document.getElementById('feedback-actions');

  // Header
  if (isCorrect) {
    header.className = 'feedback-header correct';
    header.innerHTML = '<span>✅</span> CORRETO! Muito bem!';
  } else {
    header.className = 'feedback-header incorrect';
    header.innerHTML = `<span>❌</span> INCORRETO — A alternativa correta era <strong>${correct}</strong>`;
  }

  // Explanation
  const areaExplain = getAreaExplanation(q.area);
  if (isCorrect) {
    body.innerHTML = `
      <strong>Raciocínio correto:</strong><br/>
      A alternativa <strong>${correct}</strong> está correta com base no gabarito oficial do ENEM ${q.year}.
      <br/><br/>
      ${areaExplain}
    `;
  } else {
    body.innerHTML = `
      <strong>Por que <strong>${correct}</strong> é a resposta correta:</strong><br/>
      Com base no gabarito oficial do ENEM ${q.year}, a alternativa <strong>${correct}</strong> é a resposta correta para esta questão.
      <br/><br/>
      ${areaExplain}
      <br/><br/>
      <span style="color: var(--accent-red);">Você selecionou: <strong>${selected}</strong></span>
    `;
  }

  // Assistance field
  if (isCorrect) {
    assist.innerHTML = '💬 Deseja aprofundar este tema ou ir para a próxima questão?';
  } else {
    assist.innerHTML = '💬 Você tem alguma dúvida sobre este assunto ou gostaria de rebater a explicação? Estude o tema e avance!';
  }

  // ── AI CHAT: sempre visível após responder ──────────────────────
  state.chatMessages = [];
  const chatBox = document.getElementById('ai-chat-box');
  const chatMsgs = document.getElementById('ai-chat-messages');
  chatBox.style.display = 'flex';
  chatMsgs.innerHTML = '';

  if (!state.apiKey) {
    // No key: show inline setup prompt
    chatMsgs.innerHTML = `
      <div class="ai-msg ai-msg-model" style="width:100%;max-width:100%;">
        <strong>✨ Tutor IA AETR</strong><br/><br/>
        Para ativar o assistente de IA, cole sua <strong>GEMINI_API_KEY</strong> abaixo.
        Você pode obter uma chave gratuita em 
        <a href="https://aistudio.google.com" target="_blank" style="color:var(--accent-blue)">aistudio.google.com</a>.
      </div>
      <div style="display:flex;gap:8px;padding:0 4px;width:100%;box-sizing:border-box;">
        <input type="password" id="inline-api-key" class="ai-chat-input"
               placeholder="Cole sua GEMINI_API_KEY aqui..."
               style="flex:1;height:44px;"
               oninput="saveApiKey(this.value)"/>
        <button class="ai-chat-send" onclick="activateChatWithKey()">✓</button>
      </div>
    `;
  } else {
    // Key present: start chat with context-aware welcome
    const welcomeMsg = isCorrect
      ? 'Parabéns pelo acerto! ✨ Quer entender por que essa alternativa é correta, ou aprofundar o tema? É só perguntar!'
      : `Você escolheu **${selected}**, mas a resposta correta é **${correct}**. Me pergunte o que quiser sobre essa questão — estou aqui para ajudar!`;
    appendChatMessage('model', welcomeMsg);
  }

  // Action buttons
  const isLast = state.current >= state.questions.length - 1;
  actions.innerHTML = '';

  if (!isLast) {
    const btnNext = document.createElement('button');
    btnNext.className = 'btn-primary';
    btnNext.innerHTML = 'Próxima Questão →';
    btnNext.onclick = nextQuestion;
    actions.appendChild(btnNext);
  } else {
    const btnFinish = document.createElement('button');
    btnFinish.className = 'btn-primary';
    btnFinish.innerHTML = '🏁 Ver Resultados';
    btnFinish.onclick = showResults;
    actions.appendChild(btnFinish);
  }

  fb.style.display = 'block';

  // Scroll to feedback
  setTimeout(() => {
    fb.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, 100);
}

// ── AI CHAT ───────────────────────────────────────────────────
// Called when user confirms API key via inline chat field
function activateChatWithKey() {
  const inlineInput = document.getElementById('inline-api-key');
  const key = (inlineInput?.value || '').trim();
  if (!key || key.length < 20) {
    inlineInput?.classList.add('error-pulse');
    setTimeout(() => inlineInput?.classList.remove('error-pulse'), 600);
    return;
  }
  saveApiKey(key);

  // Re-render the chat with the proper welcome now that we have a key
  const chatMsgs = document.getElementById('ai-chat-messages');
  chatMsgs.innerHTML = '';
  state.chatMessages = [];

  // Recover last log entry for context
  const lastLog = state.log[state.log.length - 1];
  if (!lastLog) return;

  const welcomeMsg = lastLog.correct
    ? 'Chave configurada! ✨ Quer entender por que essa alternativa é correta ou aprofundar o tema?'
    : `Chave configurada! Você escolheu **${lastLog.selectedLetter}**, mas o gabarito é **${lastLog.correctLetter}**. Pergunte à vontade!`;
  appendChatMessage('model', welcomeMsg);
}

function handleChatKey(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendChatMessage();
  }
}

function appendChatMessage(role, text) {
  const container = document.getElementById('ai-chat-messages');
  const div = document.createElement('div');
  div.className = `ai-msg ai-msg-${role}`;
  // Basic markdown to HTML
  const formatted = escapeHtml(text)
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .replace(/\n/g, '<br/>');
  div.innerHTML = formatted;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
}

async function sendChatMessage() {
  const input = document.getElementById('ai-chat-input');
  const btn = document.getElementById('ai-chat-send');
  const text = input.value.trim();
  if (!text) return;

  input.value = '';
  appendChatMessage('user', text);
  state.chatMessages.push({ role: 'user', text });

  // Add loading animation
  const container = document.getElementById('ai-chat-messages');
  const loadingId = 'loading-' + Date.now();
  const loadingHtml = `<div class="ai-msg ai-msg-model" id="${loadingId}"><div class="loading-dots"><span></span><span></span><span></span></div></div>`;
  container.insertAdjacentHTML('beforeend', loadingHtml);
  container.scrollTop = container.scrollHeight;
  btn.disabled = true;

  // Prepare context
  const q = state.questions[state.current];
  const qText = q.content.filter(c => c.type === 'text').map(c => c.content).join(' ');
  const altsText = q.alternatives.map(a => `${a.letter}) ${a.content.filter(c => c.type === 'text').map(c => c.content).join(' ')}`).join('\n');
  const correctLetter = q.correctAnswer;
  const selectedLetter = state.log[state.log.length - 1].selectedLetter;
  const isCorrect = state.log[state.log.length - 1].correct;

  const payload = {
    apiKey: state.apiKey,
    questionContext: {
      number: q.number,
      year: q.year,
      area: q.area,
      difficulty: q.difficulty,
      questionText: qText,
      alternativesText: altsText,
      correctLetter,
      selectedLetter,
      isCorrect
    },
    messages: state.chatMessages
  };

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    
    document.getElementById(loadingId)?.remove();
    btn.disabled = false;
    
    if (!res.ok) {
      const err = await res.json();
      appendChatMessage('model', `**Erro:** ${err.error || 'Falha ao conectar com o Tutor IA.'}`);
      return;
    }

    const data = await res.json();
    appendChatMessage('model', data.reply);
    state.chatMessages.push({ role: 'assistant', text: data.reply });

  } catch (err) {
    document.getElementById(loadingId)?.remove();
    btn.disabled = false;
    appendChatMessage('model', `**Erro:** Não foi possível conectar ao servidor.`);
  }
}

// ── NAVIGATION ─────────────────────────────────────────────────
function nextQuestion() {
  state.current++;
  if (state.current >= state.questions.length) {
    showResults();
  } else {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(renderQuestion, 150);
  }
}

// ── RESULTS ────────────────────────────────────────────────────
function showResults() {
  showScreen('screen-results');

  const log = state.log;
  const total = log.length;
  const correct = log.filter(l => l.correct).length;
  const wrong = total - correct;
  const pct = total > 0 ? Math.round((correct / total) * 100) : 0;

  // Trophy
  const trophy = document.getElementById('results-trophy');
  if (pct >= 80) trophy.textContent = '🏆';
  else if (pct >= 60) trophy.textContent = '🥈';
  else if (pct >= 40) trophy.textContent = '🥉';
  else trophy.textContent = '📚';

  document.getElementById('results-sub').textContent =
    pct >= 80 ? 'Excelente desempenho!' :
    pct >= 60 ? 'Bom desempenho, continue praticando!' :
    pct >= 40 ? 'Continue estudando — você está evoluindo!' :
                'Não desanime! A prática leva à perfeição.';

  // Score circle animation
  document.getElementById('score-num').textContent = correct;
  document.getElementById('score-denom').textContent = `/${total}`;
  document.getElementById('score-pct').textContent = `${pct}% de acertos`;

  const circumference = 314.16;
  const offset = circumference - (circumference * pct / 100);
  setTimeout(() => {
    document.getElementById('score-circle-fg').style.strokeDashoffset = offset;
  }, 100);

  // TRI score
  const triScore = calculateTRI(log);
  document.getElementById('tri-value').textContent = `${triScore} / 1000`;
  setTimeout(() => {
    document.getElementById('tri-fill').style.width = (triScore / 10) + '%';
  }, 300);

  // Breakdown by area
  renderBreakdown(log);

  // Difficulty
  renderDifficultyBreakdown(log);

  // Update progress label
  document.getElementById('progress-label').textContent = `${total} / ${state.questions.length}`;
  document.getElementById('progress-fill').style.width = '100%';
}

// ── TRI SCORE CALCULATION ──────────────────────────────────────
function calculateTRI(log) {
  if (log.length === 0) return 0;

  // Base score from correct answers (0-1000)
  const total = log.length;
  const correct = log.filter(l => l.correct).length;
  let baseScore = (correct / total) * 1000;

  // TRI coherence penalty:
  // Count easy correct, medium correct, hard correct
  const easyLog   = log.filter(l => l.difficulty === 'facil');
  const medLog    = log.filter(l => l.difficulty === 'medio');
  const hardLog   = log.filter(l => l.difficulty === 'dificil');

  const easyCorrect = easyLog.filter(l => l.correct).length;
  const medCorrect  = medLog.filter(l => l.correct).length;
  const hardCorrect = hardLog.filter(l => l.correct).length;

  const easyRate = easyLog.length > 0 ? easyCorrect / easyLog.length : null;
  const medRate  = medLog.length > 0  ? medCorrect / medLog.length   : null;
  const hardRate = hardLog.length > 0 ? hardCorrect / hardLog.length : null;

  // Incoherence: getting hard ones right but failing easy ones
  let penaltyFactor = 1.0;

  if (easyRate !== null && hardRate !== null) {
    const incoherence = hardRate - easyRate;
    if (incoherence > 0.3) {
      // Heavy penalty: answering hard correctly but easy incorrectly
      penaltyFactor -= incoherence * 0.35;
    }
  }
  if (easyRate !== null && medRate !== null) {
    const incoherence2 = medRate - easyRate;
    if (incoherence2 > 0.3) {
      penaltyFactor -= incoherence2 * 0.15;
    }
  }

  penaltyFactor = Math.max(0.5, penaltyFactor);

  let triScore = Math.round(baseScore * penaltyFactor);
  triScore = Math.max(0, Math.min(1000, triScore));

  return triScore;
}

// ── BREAKDOWN RENDERING ────────────────────────────────────────
function renderBreakdown(log) {
  const areas = ['linguagens', 'humanas', 'natureza', 'matematica'];
  const section = document.getElementById('breakdown-section');

  let html = '<h4>Por Área de Conhecimento</h4>';

  for (const area of areas) {
    const areaLog = log.filter(l => l.area === area);
    if (areaLog.length === 0) continue;

    const areaCorrect = areaLog.filter(l => l.correct).length;
    const areaPct = Math.round((areaCorrect / areaLog.length) * 100);
    const meta = AREAS[area];

    const barColor = meta ? meta.color : '#4f8cff';

    html += `
      <div class="breakdown-row">
        <span class="breakdown-label" style="color:${barColor}">
          ${meta?.emoji || ''} ${meta?.label || area}
        </span>
        <div class="breakdown-bar-wrap">
          <div class="breakdown-bar" style="width:0%; background:${barColor}; transition: width 1s ease 0.5s;"
            data-target="${areaPct}"></div>
        </div>
        <span class="breakdown-pct">${areaCorrect}/${areaLog.length}</span>
      </div>
    `;
  }

  section.innerHTML = html;

  // Animate bars
  setTimeout(() => {
    section.querySelectorAll('.breakdown-bar').forEach(bar => {
      const target = bar.getAttribute('data-target');
      bar.style.width = target + '%';
    });
  }, 200);
}

function renderDifficultyBreakdown(log) {
  const diffs = [
    { key: 'facil',   label: 'Fáceis',   color: 'var(--accent-green)',  emoji: '🟢' },
    { key: 'medio',   label: 'Médias',   color: 'var(--accent-yellow)', emoji: '🟡' },
    { key: 'dificil', label: 'Difíceis', color: 'var(--accent-red)',    emoji: '🔴' },
  ];

  const section = document.getElementById('diff-section');
  let html = '<h4>Por Dificuldade (heurística TRI)</h4><div class="diff-grid">';

  for (const d of diffs) {
    const pool = log.filter(l => l.difficulty === d.key);
    const correct = pool.filter(l => l.correct).length;
    const pct = pool.length > 0 ? Math.round((correct / pool.length) * 100) : 0;

    html += `
      <div class="diff-card">
        <div class="diff-card-label" style="color:${d.color}">${d.emoji} ${d.label}</div>
        <div class="diff-card-val" style="color:${d.color}">${correct}<span style="font-size:16px;color:var(--text-muted)">/${pool.length}</span></div>
        <div class="diff-card-sub">${pct}% acertos</div>
      </div>
    `;
  }

  html += '</div>';
  section.innerHTML = html;
}

// ── REVIEW WRONG ANSWERS ───────────────────────────────────────
function reviewWrong() {
  const wrongItems = state.log.filter(l => !l.correct).map(l => l.question);
  if (wrongItems.length === 0) {
    alert('Parabéns! Você não errou nenhuma questão nesta sessão! 🎉');
    return;
  }
  // Load wrong questions as a new session
  state.questions = wrongItems;
  state.current = 0;
  state.log = [];
  showScreen('screen-question');
  renderQuestion();
}

// ── QUIT MODAL ─────────────────────────────────────────────────
function confirmQuit() {
  document.getElementById('modal-quit').style.display = 'flex';
}

function closeModal() {
  document.getElementById('modal-quit').style.display = 'none';
}

// Close modal on overlay click
document.getElementById('modal-quit').addEventListener('click', function(e) {
  if (e.target === this) closeModal();
});

// ── SVG GRADIENT DEF ──────────────────────────────────────────
// Inject SVG gradient for score circle
function injectSVGDefs() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'svg-defs');
  svg.style.position = 'absolute';
  svg.style.width = '0';
  svg.style.height = '0';
  svg.innerHTML = `
    <defs>
      <linearGradient id="scoreGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" style="stop-color:#4f8cff"/>
        <stop offset="100%" style="stop-color:#a855f7"/>
      </linearGradient>
    </defs>
  `;
  document.body.prepend(svg);
}

// ── KEYBOARD SHORTCUTS ─────────────────────────────────────────
document.addEventListener('keydown', (e) => {
  const screen = document.querySelector('.screen.active');
  if (!screen) return;

  // In question screen: A/B/C/D/E to select alternative, Enter to go next
  if (screen.id === 'screen-question' && !state.answered) {
    const letter = e.key.toUpperCase();
    if (['A', 'B', 'C', 'D', 'E'].includes(letter)) {
      const btn = document.getElementById(`alt-${letter}`);
      if (btn && !btn.disabled) btn.click();
    }
  }

  if (screen.id === 'screen-question' && state.answered && e.key === 'Enter') {
    const actions = document.getElementById('feedback-actions');
    const firstBtn = actions?.querySelector('button');
    if (firstBtn) firstBtn.click();
  }

  // Escape to show quit modal
  if (screen.id === 'screen-question' && e.key === 'Escape') {
    confirmQuit();
  }
});

// ── INIT ───────────────────────────────────────────────────────
injectSVGDefs();
initHome();
