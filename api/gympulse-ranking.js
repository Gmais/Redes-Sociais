// Recebe o ranking do dia exportado pelo Gympulse e publica no Instagram da
// ACADEMIA (Planeta Corpo Club+) como Story, via Zernio.
//
// Fluxo: Gympulse (cron no horario de cada dia) -> POST aqui com o ranking em
// JSON -> geramos o card em PNG (lib/ranking-card.js, mesmo desenho do app) ->
// sobe a imagem no storage da Zernio -> cria o Story com publishNow.
//
// Seguranca: so aceita quem manda o segredo compartilhado (GYMPULSE_RANKING_SECRET,
// variavel do Vercel; o mesmo valor fica em instagran_export_config no Gympulse).
// Idempotencia: cada dia tem uma chave (ex.: planeta-corpo-2026-10-13); reenvio da
// mesma chave nao publica de novo. O controle fica na chave gympulse_ranking_log
// do painel_gilson_state.
//
// Corpo (v1):
//   { version: 1, idempotencyKey, mode?: 'publish'|'upload'|'render',
//     theme: 'gold'|'dark'|'neon'|'orange'|'pink'|'purple',
//     tenant: { name }, weekdayLabel, dateLabel, caption?,
//     students: [{ name, points, calories, minutes, levelIcon?, avatarUrl?, avatarColor? }] (top 10) }
//   mode 'render'  -> so devolve o PNG (base64), sem tocar na Zernio
//   mode 'upload'  -> gera e sobe a imagem na Zernio, sem criar o post
//   mode 'publish' -> (padrao) publica o Story agora
//
// GET (cron do Vercel, seg-sex 22h/23h BRT): dispara a exportacao no Gympulse,
// sem depender do pg_cron de la (ver lib/gympulse-ranking-trigger.js).

const crypto = require('crypto');
const { renderRankingCard, THEMES } = require('../lib/ranking-card');
const { renderRankingMensal, validarMensal, usuarioInstagram } = require('../lib/ranking-mensal');
const triggerExport = require('../lib/gympulse-ranking-trigger');

const ZERNIO_BASE = 'https://zernio.com/api/v1';
// Mesmo ID da conta da Academia usado em publish-zernio.js (ZERNIO_ACCOUNT_ACADEMIA troca a conta).
const ACADEMIA_ACCOUNT_ID = process.env.ZERNIO_ACCOUNT_ACADEMIA || '6ace80c0a737012bc49cb80c';

// Mesmo Supabase do painel (anon key publica, igual a de auto-publish.js / sync-posts.js).
const SUPABASE_URL = 'https://ggphrgfgckpsspbsguhp.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdncGhyZ2ZnY2twc3NwYnNndWhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg3NzE2NDUsImV4cCI6MjEwNDM0NzY0NX0.t_dF5I6c0wCBqOnJd6ko6Jpu_ZQyQ5ulA8buRYLAMMk';
const LOG_KEY = 'gympulse_ranking_log';
const IN_PROGRESS_MS = 10 * 60 * 1000;
const MAX_LOG_ENTRIES = 60;

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function supabase(path, options = {}) {
  return fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
}

async function readLog() {
  const res = await supabase(`painel_gilson_state?key=eq.${LOG_KEY}&select=value`);
  if (!res.ok) throw new Error('Falha ao ler o controle de publicacoes (Supabase ' + res.status + ')');
  const rows = await res.json();
  const value = rows[0] && rows[0].value;
  return value && typeof value === 'object' ? value : {};
}

async function writeLog(log) {
  // mantem so as entradas mais recentes
  const entries = Object.entries(log).sort((a, b) => String(b[1].at || '').localeCompare(String(a[1].at || ''))).slice(0, MAX_LOG_ENTRIES);
  const res = await supabase('painel_gilson_state', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{ key: LOG_KEY, value: Object.fromEntries(entries), updated_at: new Date().toISOString() }]),
  });
  if (!res.ok) throw new Error('Falha ao gravar o controle de publicacoes (Supabase ' + res.status + ')');
}

// Le, altera uma entrada e grava (relendo antes, para nao pisar numa gravacao paralela).
async function setLogEntry(key, entry) {
  const log = await readLog();
  log[key] = { ...(log[key] || {}), ...entry, at: new Date().toISOString() };
  await writeLog(log);
}

const ZERNIO_TIMEOUT_MS = 20 * 1000;

async function zernio(path, apiKey, options = {}) {
  const res = await fetch(`${ZERNIO_BASE}${path}`, {
    ...options,
    signal: options.signal || AbortSignal.timeout(ZERNIO_TIMEOUT_MS),
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  let data = {};
  try { data = await res.json(); } catch (e) { /* corpo vazio */ }
  if (!res.ok) throw new Error(`Zernio ${path} -> ${res.status}: ${data.error || JSON.stringify(data)}`);
  return data;
}

async function uploadToZernio(png, apiKey, fileName) {
  const presign = await zernio('/media/presign', apiKey, {
    method: 'POST',
    body: JSON.stringify({ filename: fileName, contentType: 'image/png' }),
  });
  const put = await fetch(presign.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'image/png' },
    body: png,
    signal: AbortSignal.timeout(ZERNIO_TIMEOUT_MS),
  });
  if (!put.ok) throw new Error('Falha ao enviar a imagem para a Zernio (status ' + put.status + ')');
  return presign.publicUrl;
}

function validate(body) {
  if (!body || body.version !== 1) return 'version deve ser 1';
  if (!/^[a-z0-9-]{6,80}$/.test(String(body.idempotencyKey || ''))) return 'idempotencyKey invalida';
  if (!THEMES[body.theme]) return 'theme desconhecido: ' + body.theme;
  if (!body.tenant || !body.tenant.name) return 'tenant.name obrigatorio';
  if (!body.weekdayLabel || !body.dateLabel) return 'weekdayLabel e dateLabel obrigatorios';
  if (!Array.isArray(body.students) || body.students.length < 3) return 'students precisa ter ao menos 3 alunos';
  for (const s of body.students.slice(0, 10)) {
    if (!s || !s.name || !Number.isFinite(s.points) || !Number.isFinite(s.calories) || !Number.isFinite(s.minutes)) {
      return 'aluno invalido (name/points/calories/minutes)';
    }
  }
  if (body.mode && !['publish', 'upload', 'render'].includes(body.mode)) return 'mode invalido';
  return null;
}

// ── Ranking do mês (dia 1º) e da semana (sábado): capa + geral + um Story por nível ──
// (lib/ranking-mensal.js). O da semana nunca começa antes de sábado 12h15 (Brasília).
// Os Stories são agendados na Zernio na ordem, com 4 a 6 minutos (sorteado, em segundos) entre um e
// outro, para não parecer automático. 6 telas = cerca de 25 min.
// Se uma execução cair no meio, a seguinte reaproveita as telas já agendadas (log.feitos).
const INTERVALO_MIN_MS = 4 * 60 * 1000;
const INTERVALO_MAX_MS = 6 * 60 * 1000;
const ESPERA_PRIMEIRO_MS = 2 * 60 * 1000;

// Horário de cada Story: o primeiro em `inicio`, os seguintes somando um intervalo sorteado
function horariosDosStories(inicio, quantidade, sortear = Math.random) {
  const out = [];
  let t = inicio;
  for (let i = 0; i < quantidade; i++) {
    if (i > 0) t += INTERVALO_MIN_MS + Math.round(sortear() * (INTERVALO_MAX_MS - INTERVALO_MIN_MS) / 1000) * 1000;
    out.push(t);
  }
  return out;
}

// Cria um Story na conta da Academia marcando os alunos com @ (userTags da Zernio).
// Se a Zernio recusar por causa das marcações (ex.: @ que não existe), cria de novo SEM elas:
// o ranking nunca deixa de sair por causa de uma marcação.
async function criarStory(apiKey, { url, content = '', quando, marcacoes = [] }) {
  const corpo = (tags) => JSON.stringify({
    content,
    mediaItems: [{ type: 'image', url }],
    platforms: [{
      platform: 'instagram', accountId: ACADEMIA_ACCOUNT_ID,
      platformSpecificData: { contentType: 'story', ...(tags.length ? { userTags: tags } : {}) },
    }],
    ...(quando ? { scheduledFor: new Date(quando).toISOString(), timezone: 'America/Sao_Paulo' } : { publishNow: true }),
  });
  try {
    const created = await zernio('/posts', apiKey, { method: 'POST', body: corpo(marcacoes) });
    return { created, marcados: marcacoes.length, semMarcacao: null };
  } catch (e) {
    if (!marcacoes.length) throw e;
    console.warn('[gympulse-ranking] marcações recusadas, enviando sem elas:', e.message);
    const created = await zernio('/posts', apiKey, { method: 'POST', body: corpo([]) });
    return { created, marcados: 0, semMarcacao: String(e.message || e).slice(0, 200) };
  }
}

// Mensagens do Instagram/Zernio quando o problema é uma marcação (@ privado, inexistente ou inválido)
function ehErroDeMarcacao(msg) {
  return /private profile|invalid username|cannot load user|user ?tag/i.test(String(msg || ''));
}

// Usernames que o Instagram não conseguiu carregar, como vêm na mensagem de erro
function usuariosRecusados(msg) {
  const m = String(msg || '').match(/cannot be accessed:\s*(.+)$/i);
  if (!m) return [];
  return m[1].split(/[,\s]+/).map((u) => u.replace(/^@/, '').toLowerCase()).filter(Boolean);
}

// Cria o Story e confere na Zernio o status real (a publicação é assíncrona): até ~20s.
// aoCriar({ postId, marcados, semMarcacao }) roda logo após a criação, para o log guardar o postId antes da espera.
async function enviarStoryConfirmado(apiKey, opts, aoCriar) {
  const { created, marcados, semMarcacao } = await criarStory(apiKey, opts);
  const postId = created.post ? created.post._id : created._id;
  if (aoCriar) await aoCriar({ postId, marcados, semMarcacao });
  let status = 'pending';
  let permalink = null;
  let errorMessage = null;
  for (let i = 0; i < 5; i++) {
    await sleep(4000);
    try {
      const data = await zernio(`/posts/${postId}`, apiKey);
      const post = data.post || data;
      const ig = (post.platforms || []).find((p) => p.platform === 'instagram');
      const igStatus = String((ig && ig.status) || '').toLowerCase();
      if (igStatus === 'published') { status = 'published'; permalink = ig.platformPostUrl || null; break; }
      if (igStatus === 'failed') { status = 'failed'; errorMessage = ig.errorMessage || 'Zernio reportou falha'; break; }
    } catch (e) { /* tenta de novo */ }
  }
  return { postId, status, permalink, errorMessage, marcados, semMarcacao };
}

const tipoRanking = (body) => (body.kind === 'weekly' ? 'semanal' : 'mensal');
const SEMANAL_A_PARTIR = 'T12:15:00-03:00'; // sábado (weekEnd), 12h15 de Brasília

// Primeiro Story: daqui a 2 minutos; no semanal, não antes de sábado 12h15
function inicioDosStories(body, agora = Date.now()) {
  const cedo = agora + ESPERA_PRIMEIRO_MS;
  if (body.kind !== 'weekly') return cedo;
  return Math.max(cedo, Date.parse(body.weekEnd + SEMANAL_A_PARTIR));
}

// Status real, na Zernio, dos Stories de um ranking já enviado (diagnóstico, só leitura).
// POST { acao: 'status', idempotencyKey } com o mesmo x-gympulse-secret.
async function statusRanking(body, res) {
  const apiKey = process.env.ZERNIO_API_KEY;
  const entry = (await readLog())[String(body.idempotencyKey || '')];
  if (!entry) {
    res.status(404).json({ error: 'chave nao encontrada no log' });
    return;
  }
  const ids = entry.postIds || (entry.postId ? [entry.postId] : []);
  const stories = [];
  for (const id of ids) {
    try {
      const data = await zernio(`/posts/${id}`, apiKey);
      const post = data.post || data;
      const ig = (post.platforms || []).find((p) => p.platform === 'instagram') || {};
      stories.push({
        id, status: post.status || null, instagram: ig.status || null, agendado: post.scheduledFor || null,
        publicadoEm: ig.publishedAt || post.publishedAt || null, erro: ig.errorMessage || null, link: ig.platformPostUrl || null,
      });
    } catch (e) {
      stories.push({ id, erro: String(e.message || e).slice(0, 200) });
    }
  }
  res.status(200).json({ ok: true, log: { status: entry.status, at: entry.at, telas: entry.feitos ? Object.keys(entry.feitos) : null }, stories });
}

// Ordem dos Stories do ranking mensal/semanal
const TELAS_ORDEM = ['capa', 'beginner', 'amateur', 'elite', 'professional', 'geral', 'encerramento'];

// Marcações (userTags) do post na Zernio, qualquer que seja o formato em que a Zernio as devolva
function marcasDoPost(post, ig) {
  const candidatos = [
    ig && ig.platformSpecificData && ig.platformSpecificData.userTags,
    ...((post && post.platforms) || []).filter((p) => p.platform === 'instagram').map((p) => p.platformSpecificData && p.platformSpecificData.userTags),
    post && post.platformSpecificData && post.platformSpecificData.userTags,
  ];
  return candidatos.find((c) => Array.isArray(c)) || [];
}

// Reparo do ranking mensal/semanal: republica, sem o @ recusado, os Stories que falharam por marcação
// (ou os pedidos em `telas`, ex.: apagados no Instagram). Agenda a partir de agora, na ordem das telas.
// POST { acao: 'reparar', idempotencyKey, telas?, retirar?, imagens?, dryRun? }
async function repararRanking(body, res) {
  const apiKey = process.env.ZERNIO_API_KEY;
  const key = String(body.idempotencyKey || '');
  const entry = (await readLog())[key];
  if (!entry || !entry.feitos) {
    res.status(404).json({ error: 'chave nao encontrada no log (so ranking mensal/semanal)' });
    return;
  }
  const pedidas = Array.isArray(body.telas) ? new Set(body.telas) : null;
  const retirarPedidos = new Set((Array.isArray(body.retirar) ? body.retirar : []).map((u) => String(u).replace(/^@/, '').toLowerCase()));
  const imagens = body.imagens || {};

  const planos = [];
  for (const tela of TELAS_ORDEM) {
    const postId = entry.feitos[tela];
    if (!postId) continue;
    if (pedidas && !pedidas.has(tela)) continue;
    let post = null;
    try { const data = await zernio(`/posts/${postId}`, apiKey); post = data.post || data; } catch (e) { /* sem o post na Zernio: usa a imagem informada */ }
    const ig = post ? ((post.platforms || []).find((p) => p.platform === 'instagram') || {}) : {};
    // automático: só as telas que o Instagram recusou por marcação
    if (!pedidas && !(String(ig.status || '').toLowerCase() === 'failed' && ehErroDeMarcacao(ig.errorMessage))) continue;
    const recusados = new Set([...usuariosRecusados(ig.errorMessage), ...retirarPedidos]);
    const marcas = marcasDoPost(post, ig);
    const marcacoes = marcas.filter((m) => !recusados.has(String(m.username).toLowerCase()));
    const url = (post && post.mediaItems && post.mediaItems[0] && post.mediaItems[0].url) || imagens[tela] || null;
    planos.push({ tela, postIdAntigo: postId, url, marcacoes, removidas: marcas.length - marcacoes.length, erroAntigo: ig.errorMessage || null });
  }

  if (body.dryRun) {
    res.status(200).json({
      ok: true, dryRun: true,
      plano: planos.map((p) => ({ tela: p.tela, temImagem: !!p.url, marcacoes: p.marcacoes.map((m) => m.username), removidas: p.removidas, erroAntigo: p.erroAntigo })),
    });
    return;
  }
  if (!planos.length) {
    res.status(200).json({ ok: true, reparos: [], motivo: 'nenhuma tela para reparar' });
    return;
  }
  const semImagem = planos.find((p) => !p.url);
  if (semImagem) {
    res.status(502).json({ error: `Sem a imagem da tela ${semImagem.tela}: informe imagens.${semImagem.tela}` });
    return;
  }

  // quando: horário do primeiro Story (ISO, no futuro); padrão: daqui a pouco
  // legenda: texto do Story. A Zernio recusa conteúdo idêntico já publicado nas últimas 24h, então
  // republicar a mesma arte pode exigir uma legenda diferente (Story não mostra legenda no Instagram)
  const inicio = body.quando && Date.parse(body.quando) > Date.now() + 60000 ? Date.parse(body.quando) : Date.now() + ESPERA_PRIMEIRO_MS;
  const legenda = String(body.legenda || '').slice(0, 500);
  const horarios = horariosDosStories(inicio, planos.length);
  const reparos = [];
  try {
    for (let i = 0; i < planos.length; i++) {
      const p = planos[i];
      const { created, marcados, semMarcacao } = await criarStory(apiKey, { url: p.url, content: legenda, quando: horarios[i], marcacoes: p.marcacoes });
      const novoId = created.post ? created.post._id : created._id;
      entry.feitos[p.tela] = novoId;
      reparos.push({ tela: p.tela, postIdAntigo: p.postIdAntigo, postId: novoId, marcados, removidas: p.removidas, marcacaoRecusada: semMarcacao, quando: new Date(horarios[i]).toISOString() });
    }
  } finally {
    // grava o que já saiu, mesmo que uma das telas falhe
    if (reparos.length) {
      const postIds = TELAS_ORDEM.filter((t) => entry.feitos[t]).map((t) => entry.feitos[t]);
      await setLogEntry(key, { feitos: entry.feitos, postIds, reparos: [...(entry.reparos || []), ...reparos] });
    }
  }
  res.status(200).json({ ok: true, reparos });
}

async function publicarMensal(body, res) {
  const problem = validarMensal(body);
  if (problem) {
    res.status(400).json({ error: problem });
    return;
  }
  const mode = body.mode || 'publish';
  const key = body.idempotencyKey;
  const apiKey = process.env.ZERNIO_API_KEY;
  try {
    if (mode !== 'render' && !apiKey) {
      res.status(500).json({ error: 'ZERNIO_API_KEY nao configurada no Vercel.' });
      return;
    }
    let feitos = {};
    let inicioAnterior = null; // num reenvio, o card do painel continua no horário do 1º Story
    if (mode === 'publish') {
      const entry = (await readLog())[key];
      if (entry && (entry.status === 'sent' || entry.status === 'ok')) {
        res.status(200).json({ ok: true, duplicate: true, status: entry.status, postIds: entry.postIds || [] });
        return;
      }
      if (entry && entry.status === 'publishing' && Date.now() - Date.parse(entry.at) < IN_PROGRESS_MS) {
        res.status(409).json({ error: 'Publicacao desta chave ja esta em andamento', status: 'publishing' });
        return;
      }
      feitos = (entry && entry.feitos) || {};
      inicioAnterior = (entry && entry.inicio) || null;
      await setLogEntry(key, { status: 'publishing', theme: tipoRanking(body), feitos });
    }

    const { variante, telas } = await renderRankingMensal(body);
    if (mode === 'render') {
      res.status(200).json({ ok: true, mode, variante, telas: telas.map((t) => t.tela), pngs: telas.map((t) => t.png.toString('base64')) });
      return;
    }

    const urls = [];
    for (const t of telas) urls.push(feitos[t.tela] ? null : await uploadToZernio(t.png, apiKey, `ranking-${key}-${t.tela}.png`));
    if (mode === 'upload') {
      res.status(200).json({ ok: true, mode, variante, telas: telas.map((t) => t.tela), urls });
      return;
    }

    // Horários só para as telas que faltam (num reenvio, as já agendadas ficam como estão)
    const pendentes = telas.filter((t) => !feitos[t.tela]);
    const horariosPendentes = horariosDosStories(inicioDosStories(body), pendentes.length);
    const horarios = telas.map((t) => (feitos[t.tela] ? null : horariosPendentes[pendentes.indexOf(t)]));
    let marcados = 0;
    let marcacaoRecusada = null;
    for (let i = 0; i < telas.length; i++) {
      const tela = telas[i].tela;
      if (feitos[tela]) continue;
      const { created, marcados: m, semMarcacao } = await criarStory(apiKey, { url: urls[i], quando: horarios[i], marcacoes: telas[i].marcacoes || [] });
      feitos[tela] = created.post ? created.post._id : created._id;
      marcados += m;
      if (semMarcacao) marcacaoRecusada = semMarcacao;
      await setLogEntry(key, { status: 'publishing', feitos });
    }
    const postIds = telas.map((t) => feitos[t.tela]);
    await setLogEntry(key, { status: 'sent', theme: tipoRanking(body), variante, feitos, postIds, marcados, marcacaoRecusada, inicio: inicioAnterior || new Date(horariosPendentes[0] || Date.now()).toISOString() }); // inicio: o painel mostra o card nesse dia/hora
    // imagens: link de cada tela enviada agora (o GymPulse manda no WhatsApp de cada aluno a tela em que ele aparece)
    const imagens = Object.fromEntries(telas.map((t, i) => [t.tela, urls[i]]).filter(([, u]) => u));
    res.status(200).json({ ok: true, status: 'sent', variante, telas: telas.map((t) => t.tela), postIds, marcados, marcacaoRecusada, imagens });
  } catch (e) {
    console.error('[gympulse-ranking mensal]', e);
    if (mode === 'publish') {
      try { await setLogEntry(key, { status: 'error', errorMessage: String(e.message || e).slice(0, 300) }); } catch (_) { /* melhor esforco */ }
    }
    res.status(502).json({ error: e.message || 'Erro inesperado ao publicar o ranking do mes.' });
  }
}

module.exports = async (req, res) => {
  if (req.method === 'GET') return triggerExport(req, res);
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Metodo nao permitido' });
    return;
  }
  const secret = process.env.GYMPULSE_RANKING_SECRET;
  if (!secret) {
    res.status(503).json({ error: 'GYMPULSE_RANKING_SECRET nao configurada no Vercel.' });
    return;
  }
  if (!safeEqual(req.headers['x-gympulse-secret'], secret)) {
    res.status(401).json({ error: 'Nao autorizado' });
    return;
  }

  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch (e) {
    res.status(400).json({ error: 'JSON invalido' });
    return;
  }
  if (body && body.acao === 'status') return statusRanking(body, res);
  if (body && body.acao === 'reparar') return repararRanking(body, res).catch((e) => res.status(502).json({ error: e.message || 'Falha no reparo do ranking.' }));
  if (body && (body.kind === 'monthly' || body.kind === 'weekly')) return publicarMensal(body, res);
  const problem = validate(body);
  if (problem) {
    res.status(400).json({ error: problem });
    return;
  }

  const mode = body.mode || 'publish';
  const key = body.idempotencyKey;
  const apiKey = process.env.ZERNIO_API_KEY;

  try {
    if (mode !== 'render' && !apiKey) {
      res.status(500).json({ error: 'ZERNIO_API_KEY nao configurada no Vercel.' });
      return;
    }

    // Duplicidade / publicacao em andamento (so no modo real)
    if (mode === 'publish') {
      const entry = (await readLog())[key];
      if (entry && (entry.status === 'sent' || entry.status === 'ok')) {
        res.status(200).json({ ok: true, duplicate: true, status: entry.status, postId: entry.postId || null });
        return;
      }
      if (entry && entry.status === 'publishing' && Date.now() - Date.parse(entry.at) < IN_PROGRESS_MS) {
        res.status(409).json({ error: 'Publicacao desta chave ja esta em andamento', status: 'publishing' });
        return;
      }
      await setLogEntry(key, { status: 'publishing', theme: body.theme });
    }

    const png = await renderRankingCard(body);
    if (mode === 'render') {
      res.status(200).json({ ok: true, mode, bytes: png.length, png: png.toString('base64') });
      return;
    }

    const publicUrl = await uploadToZernio(png, apiKey, `ranking-${key}.png`);
    if (mode === 'upload') {
      res.status(200).json({ ok: true, mode, bytes: png.length, publicUrl });
      return;
    }

    const caption = String(body.caption || `🏆 Ranking do dia — ${body.tenant.name}`).slice(0, 2000);
    // Ranking do dia: marca os alunos com @ cadastrado (sem posição: o card tem pódio + lista)
    const vistos = new Set();
    const marcacoes = body.students.slice(0, 10).map((s) => usuarioInstagram(s.instagram))
      .filter((u) => u && !vistos.has(u) && vistos.add(u)).map((username) => ({ username }));
    const gravarEnvio = (recusaAnterior) => (info) => setLogEntry(key, {
      status: 'sent', postId: info.postId, publicUrl, theme: body.theme,
      marcados: info.marcados, marcacaoRecusada: recusaAnterior || info.semMarcacao,
    });
    let envio = await enviarStoryConfirmado(apiKey, { url: publicUrl, content: caption, marcacoes }, gravarEnvio(null));
    let marcacaoRecusada = envio.semMarcacao;
    // O Instagram pode recusar uma marcação só depois que a Zernio aceitou o Story (@ privado ou
    // inexistente), e aí o Story inteiro falha. Tira de novo só os @ recusados e republica (até 3 vezes);
    // se a mensagem não disser quem foi, republica sem nenhuma marcação.
    let restantes = marcacoes;
    for (let tentativa = 1; envio.status === 'failed' && restantes.length && ehErroDeMarcacao(envio.errorMessage) && tentativa <= 3; tentativa++) {
      const recusados = usuariosRecusados(envio.errorMessage);
      const sobram = restantes.filter((m) => !recusados.includes(String(m.username).toLowerCase()));
      restantes = sobram.length < restantes.length ? sobram : [];
      marcacaoRecusada = 'Instagram recusou a marcação: ' + String(envio.errorMessage).slice(0, 200);
      console.warn('[gympulse-ranking]', marcacaoRecusada);
      envio = await enviarStoryConfirmado(apiKey, { url: publicUrl, content: caption, marcacoes: restantes }, gravarEnvio(marcacaoRecusada));
    }
    const { postId, status, permalink, errorMessage, marcados } = envio;

    if (status === 'published') await setLogEntry(key, { status: 'ok', permalink });
    if (status === 'failed') await setLogEntry(key, { status: 'error', errorMessage });

    res.status(status === 'failed' ? 502 : 200).json({
      ok: status !== 'failed', status, postId, permalink, error: errorMessage, theme: body.theme, bytes: png.length,
      marcados, marcacaoRecusada,
    });
  } catch (e) {
    console.error('[gympulse-ranking]', e);
    if (mode === 'publish') {
      try { await setLogEntry(key, { status: 'error', errorMessage: String(e.message || e).slice(0, 300) }); } catch (_) { /* melhor esforco */ }
    }
    res.status(502).json({ error: e.message || 'Erro inesperado ao publicar o ranking.' });
  }
};
