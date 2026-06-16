const express = require('express');
const path = require('path');
const fs = require('fs');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

// Load .env file manually if it exists
try {
  const envFile = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
  envFile.split('\n').forEach(line => {
    const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
    if (match) {
      const key = match[1];
      let value = match[2] || '';
      if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
      if (value.startsWith("'") && value.endsWith("'")) value = value.slice(1, -1);
      if (!process.env[key]) process.env[key] = value.trim();
    }
  });
} catch (e) { }

const app = express();
const PORT = 3000;

// Security Middlewares
app.use(helmet());
app.use(express.json({ limit: '50kb' }));

// ─── DATA SOURCES ────────────────────────────────────────────────────────────
// 2021 files may be missing — the try/catch handles it gracefully
const DATA_SOURCES = [
  { year: 2021, day: 1, area: 'dia1', path: path.join(__dirname, 'data', 'ENEM_2021_dia1', 'output_ENEM 2021 dia 1', 'output.json') },
  { year: 2021, day: 2, area: 'dia2', path: path.join(__dirname, 'data', 'ENEM_2021_dia2', 'output_ENEM 2021 dia 2', 'output.json') },
  { year: 2022, day: 1, area: 'dia1', path: path.join(__dirname, 'data', 'ENEM_2022_dia1', 'output_ENEM 2022 dia 1', 'output.json') },
  { year: 2022, day: 2, area: 'dia2', path: path.join(__dirname, 'data', 'ENEM_2022_dia2', 'output_ENEM 2022 dia 2', 'output.json') },
  { year: 2023, day: 1, area: 'dia1', path: path.join(__dirname, 'data', 'ENEM_2023_dia1', 'output_ENEM 2023 dia 1', 'output.json') },
  { year: 2023, day: 2, area: 'dia2', path: path.join(__dirname, 'data', 'ENEM_2023_dia2', 'output_ENEM 2023 dia 2', 'output.json') },
  { year: 2024, day: 1, area: 'dia1', path: path.join(__dirname, 'data', 'ENEM_2024_dia1', 'output_ENEM 2024 dia 1', 'output.json') },
  { year: 2024, day: 2, area: 'dia2', path: path.join(__dirname, 'data', 'ENEM_2024_dia2', 'output_ENEM 2024 dia 2', 'output.json') },
  { year: 2025, day: 1, area: 'dia1', path: path.join(__dirname, 'data', 'ENEM_2025_dia1', 'output_ENEM 2025 dia 1', 'output.json') },
  { year: 2025, day: 2, area: 'dia2', path: path.join(__dirname, 'data', 'ENEM_2025_dia2', 'output_ENEM 2025 dia 2', 'output.json') },
];

// ─── HELPERS ──────────────────────────────────────────────────────────────────
function classifyArea(qNum, day) {
  if (day === 1) return qNum <= 45 ? 'linguagens' : 'humanas';
  return qNum <= 135 ? 'natureza' : 'matematica';
}

function estimateDifficulty(qNum, area) {
  let pos;
  if (area === 'linguagens') pos = qNum;
  if (area === 'humanas') pos = qNum - 45;
  if (area === 'natureza') pos = qNum - 90;
  if (area === 'matematica') pos = qNum - 135;
  if (pos <= 15) return 'facil';
  if (pos <= 30) return 'medio';
  return 'dificil';
}

function hasGarbledText(contentArray) {
  let totalChars = 0, garbledChars = 0;
  for (const item of contentArray) {
    if (item.type === 'text' && item.content) {
      for (const ch of item.content) {
        const code = ch.charCodeAt(0);
        totalChars++;
        if (code < 32 && code !== 10 && code !== 13 && code !== 9) garbledChars++;
      }
    }
  }
  return totalChars > 0 && (garbledChars / totalChars) > 0.3;
}

// Convert content array to plain text for the AI system prompt
function contentToPlainText(contentArray) {
  if (!contentArray) return '';
  return contentArray
    .filter(i => i.type === 'text' && i.content)
    .map(i => i.content.trim())
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ─── LOAD ALL QUESTIONS ───────────────────────────────────────────────────────
let allQuestions = [];

function loadAllData() {
  console.log('📚 Carregando banco de questões ENEM 2022-2025...');
  for (const src of DATA_SOURCES) {
    try {
      const raw = fs.readFileSync(src.path, 'utf8');
      const json = JSON.parse(raw);
      const questions = json.data || [];
      let loaded = 0, skipped = 0;

      for (const q of questions) {
        const area = classifyArea(q.number, src.day);
        const difficulty = estimateDifficulty(q.number, area);

        // Rewrite absolute image paths to relative ones
        const fixPaths = (arr) => {
          if (!arr) return;
          arr.forEach(c => {
            if (c.type === 'image' && typeof c.content === 'string') {
              c.content = c.content.replace('/Users/imac/Desktop/enem/questoes_extraidas/', '');
            }
          });
        };
        fixPaths(q.content);
        for (const alt of Object.values(q.alternatives || {})) {
          fixPaths(alt.content);
        }

        if (hasGarbledText(q.content || [])) { skipped++; continue; }

        const alternatives = q.alternatives || {};
        let correctLetter = null;
        const alts = [];
        for (const key of Object.keys(alternatives).sort()) {
          const alt = alternatives[key];
          alts.push({ letter: alt.alternative, content: alt.content || [], value: alt.alternative_value });
          if (alt.correct) correctLetter = alt.alternative;
        }
        if (!correctLetter) { skipped++; continue; }

        allQuestions.push({
          id: `${src.year}_${src.day}_${q.number}`,
          year: src.year, day: src.day, number: q.number,
          area, difficulty,
          content: q.content || [],
          alternatives: alts,
          correctAnswer: correctLetter
        });
        loaded++;
      }
      console.log(`  ✅ ENEM ${src.year} Dia ${src.day}: ${loaded} questões (${skipped} ignoradas)`);
    } catch (e) {
      console.warn(`  ⚠️  ENEM ${src.year} Dia ${src.day}: ${e.message}`);
    }
  }
  console.log(`\n🎯 Total: ${allQuestions.length} questões disponíveis\n`);
}

// ─── GEMINI CHAT ENDPOINT ─────────────────────────────────────────────────────
// POST /api/chat
// Body: { apiKey, questionContext, messages: [{role, text}] }
//
// questionContext = {
//   number, year, area, difficulty,
//   questionText, alternativesText (all alts), correctLetter, selectedLetter, isCorrect
// }
// Rate Limiter para a rota de Chat (máx 15 reqs por minuto por IP)
const chatLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minuto
  max: 15,
  message: { error: 'Muitas requisições. Aguarde um minuto antes de perguntar novamente.' },
  standardHeaders: true,
  legacyHeaders: false,
});

app.post('/api/chat', chatLimiter, async (req, res) => {
  const { questionContext, messages } = req.body;
  
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey || typeof apiKey !== 'string' || apiKey.length < 20) {
    return res.status(500).json({ error: 'Erro no servidor: Chave GEMINI_API_KEY não configurada no ambiente.' });
  }
  if (!questionContext || !messages) {
    return res.status(400).json({ error: 'Dados incompletos.' });
  }
  if (!Array.isArray(messages) || messages.length > 30) {
    return res.status(400).json({ error: 'Histórico de mensagens inválido ou excedeu o limite.' });
  }

  const AREA_NAMES = {
    linguagens: 'Linguagens e Códigos',
    humanas: 'Ciências Humanas',
    natureza: 'Ciências da Natureza',
    matematica: 'Matemática',
  };
  const DIFF_NAMES = { facil: 'Fácil', medio: 'Média', dificil: 'Difícil' };

  // Build comprehensive system prompt with full question context
  const systemInstruction = `Você é o "Tutor AETR", um assistente pedagógico especializado no ENEM, integrado ao Simulado AETR. Seu papel é ajudar o estudante a compreender profundamente a questão que ele acabou de responder.

═══════════════════════════════════════════════════
CONTEXTO DA QUESTÃO ATUAL
═══════════════════════════════════════════════════
▸ Fonte: ENEM ${questionContext.year} — Questão ${questionContext.number}
▸ Área: ${AREA_NAMES[questionContext.area] || questionContext.area}
▸ Dificuldade estimada: ${DIFF_NAMES[questionContext.difficulty] || questionContext.difficulty}

ENUNCIADO COMPLETO:
${questionContext.questionText}

ALTERNATIVAS:
${questionContext.alternativesText}

▸ Alternativa CORRETA (gabarito oficial): ${questionContext.correctLetter}
▸ Alternativa escolhida pelo aluno: ${questionContext.selectedLetter}
▸ O aluno ${questionContext.isCorrect ? 'ACERTOU ✅' : 'ERROU ❌'} esta questão.
═══════════════════════════════════════════════════

SUAS DIRETRIZES:
1. Você JÁ conhece o contexto completo acima. Não peça para o aluno repetir a questão.
2. Explique o raciocínio por trás da alternativa correta com profundidade pedagógica.
3. Se o aluno errou, identifique possivelmente por que a alternativa dele pareceu atrativa (distratores).
4. Conecte o conteúdo com o que o ENEM costuma cobrar nessa área.
5. Use exemplos do cotidiano, analogias e mnemônicos quando útil.
6. Seja encorajador mas direto e preciso. Evite respostas genéricas.
7. Nunca invente fatos. Se não tiver certeza, diga claramente.
8. Responda SEMPRE em português do Brasil.
9. Formate sua resposta com markdown leve (negrito, listas) quando ajudar na clareza.
10. Mantenha respostas concisas mas completas — foque no que o aluno realmente precisa saber.`;

  // Convert messages to Gemini format
  // Gemini uses { role: 'user'|'model', parts: [{text}] }
  const geminiContents = messages.map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.text }]
  }));

  // Gemini REST API endpoint
  const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${apiKey}`;

  const requestBody = {
    system_instruction: { parts: [{ text: systemInstruction }] },
    contents: geminiContents,
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 1024,
      topP: 0.95,
    },
    safetySettings: [
      { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
      { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
    ],
  };

  try {
    const response = await fetch(GEMINI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const errText = await response.text();
      let errMsg = 'Erro na API Gemini.';
      try {
        const errJson = JSON.parse(errText);
        errMsg = errJson.error?.message || errMsg;
      } catch { }
      return res.status(response.status).json({ error: errMsg });
    }

    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return res.status(500).json({ error: 'Resposta vazia da IA.' });

    res.json({ reply: text });
  } catch (e) {
    console.error('Gemini API error:', e);
    res.status(500).json({ error: 'Erro de conexão com a IA: ' + e.message });
  }
});

// ─── ROUTES ───────────────────────────────────────────────────────────────────
app.get('/img', (req, res) => {
  const imgPath = req.query.path;
  if (!imgPath) {
    return res.status(400).json({ error: 'Invalid path' });
  }

  // Resolve path safely inside the data directory
  const resolvedPath = path.join(__dirname, 'data', imgPath);
  if (!resolvedPath.startsWith(path.join(__dirname, 'data'))) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  if (!fs.existsSync(resolvedPath)) return res.status(404).json({ error: 'Image not found' });
  res.sendFile(resolvedPath);
});

app.get('/api/stats', (req, res) => {
  const stats = {
    total: allQuestions.length,
    byArea: {
      linguagens: allQuestions.filter(q => q.area === 'linguagens').length,
      humanas: allQuestions.filter(q => q.area === 'humanas').length,
      natureza: allQuestions.filter(q => q.area === 'natureza').length,
      matematica: allQuestions.filter(q => q.area === 'matematica').length,
    },
    byYear: {},
  };
  for (const y of [2021, 2022, 2023, 2024, 2025]) {
    stats.byYear[y] = allQuestions.filter(q => q.year === y).length;
  }
  res.json(stats);
});

app.get('/api/simulado', (req, res) => {
  const mode = req.query.mode || 'completo';
  const area = req.query.area || 'all';
  const count = parseInt(req.query.count) || 10;
  let questions = [];

  if (mode === 'completo') {
    const areaRanges = {
      linguagens: [1, 45], humanas: [46, 90],
      natureza: [91, 135], matematica: [136, 180],
    };
    for (const a of ['linguagens', 'humanas', 'natureza', 'matematica']) {
      const [, end] = areaRanges[a];
      const posCount = 45;
      const byNumber = {};
      for (const q of allQuestions.filter(q => q.area === a)) {
        if (!byNumber[q.number]) byNumber[q.number] = [];
        byNumber[q.number].push(q);
      }
      const shuffled = Object.keys(byNumber).map(Number).sort(() => Math.random() - 0.5);
      const selected = [];
      for (let i = 0; i < Math.min(posCount, shuffled.length); i++) {
        const candidates = byNumber[shuffled[i]];
        selected.push(candidates[Math.floor(Math.random() * candidates.length)]);
      }
      selected.sort((a, b) => a.number - b.number);
      questions.push(...selected);
    }
  } else {
    const pool = area === 'all' ? allQuestions : allQuestions.filter(q => q.area === area);
    questions = [...pool].sort(() => Math.random() - 0.5).slice(0, Math.min(count, pool.length));
  }

  res.json({ questions, total: questions.length });
});

app.use(express.static(path.join(__dirname, 'public')));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// ─── START ────────────────────────────────────────────────────────────────────
loadAllData();
if (process.env.NODE_ENV !== 'production') {
  app.listen(PORT, () => console.log(`🚀 Simulado AETR em: http://localhost:${PORT}\n`));
}
module.exports = app;
