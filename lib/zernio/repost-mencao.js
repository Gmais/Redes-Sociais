// Repost automático de menções: um aluno marca a Academia no Story dele -> a BotPro recebe o aviso
// do Instagram (story_mention), reage com ❤️, baixa a foto/vídeo e chama esta ação -> publicamos a
// mesma mídia como Story da Academia (Zernio), marcando o aluno. O "Adicionar ao seu story" nativo
// do Instagram não existe na API; por isso é um Story próprio com a mídia dele.
//
// POST /api/zernio?acao=repost-mencao   cabeçalho x-repost-key = REPOST_MENCAO_KEY (Vercel e Railway)
//   { mid, url, tipo: 'image'|'video', username?, nome? }
// Liga/desliga e histórico: chave mencoes_reposts no painel_gilson_state ({ ativo, itens: [...] }).
// Sem limite por dia nem horário (decisão do Gilson, 30/11/2026). Mesma menção (mid) não reposta 2x.

const crypto = require('crypto');

const ZERNIO_BASE = 'https://zernio.com/api/v1';
const ACADEMIA_ACCOUNT_ID = process.env.ZERNIO_ACCOUNT_ACADEMIA || '6ace80c0a737012bc49cb80c';
const SUPABASE_URL = 'https://ggphrgfgckpsspbsguhp.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdncGhyZ2ZnY2twc3NwYnNndWhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg3NzE2NDUsImV4cCI6MjEwNDM0NzY0NX0.t_dF5I6c0wCBqOnJd6ko6Jpu_ZQyQ5ulA8buRYLAMMk';
const CHAVE_ESTADO = 'mencoes_reposts';
const MAX_ITENS = 100;
const TIMEOUT_MS = 30 * 1000;

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function mesmaChave(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function supabase(p, options = {}) {
  return fetch(`${SUPABASE_URL}/rest/v1/${p}`, {
    ...options,
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
}
async function lerEstado() {
  const r = await supabase(`painel_gilson_state?key=eq.${CHAVE_ESTADO}&select=value`);
  if (!r.ok) throw new Error('Falha ao ler mencoes_reposts (Supabase ' + r.status + ')');
  const rows = await r.json();
  const v = rows[0] && rows[0].value;
  return { ativo: !(v && v.ativo === false), itens: (v && Array.isArray(v.itens)) ? v.itens : [] };
}
// Relê antes de gravar (o painel pode ter mudado o "ativo" no meio) e mantém só os últimos itens
async function registrar(item) {
  const estado = await lerEstado();
  const itens = [item, ...estado.itens.filter((i) => i.mid !== item.mid)].slice(0, MAX_ITENS);
  const r = await supabase('painel_gilson_state', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{ key: CHAVE_ESTADO, value: { ativo: estado.ativo, itens }, updated_at: new Date().toISOString() }]),
  });
  if (!r.ok) throw new Error('Falha ao gravar mencoes_reposts (Supabase ' + r.status + ')');
}

async function zernio(path, apiKey, options = {}) {
  const res = await fetch(`${ZERNIO_BASE}${path}`, {
    ...options,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  let data = {};
  try { data = await res.json(); } catch (e) { /* corpo vazio */ }
  if (!res.ok) throw new Error(`Zernio ${path} -> ${res.status}: ${data.error || JSON.stringify(data)}`);
  return data;
}

// @ do Instagram -> usuário válido ou null (mesmo critério de lib/ranking-mensal.js)
function usuario(bruto) {
  const u = String(bruto || '').trim().toLowerCase().replace(/^@+/, '');
  return /^[a-z0-9._]{1,30}$/.test(u) && !/^\.|\.$|\.\./.test(u) ? u : null;
}

async function publicarStory({ apiKey, mediaUrl, tipo, username }) {
  const corpo = (comMarcacao) => JSON.stringify({
    content: '',
    mediaItems: [{ type: tipo, url: mediaUrl }],
    platforms: [{
      platform: 'instagram', accountId: ACADEMIA_ACCOUNT_ID,
      platformSpecificData: { contentType: 'story', ...(comMarcacao ? { userTags: [{ username }] } : {}) },
    }],
    publishNow: true,
  });
  try {
    const criado = await zernio('/posts', apiKey, { method: 'POST', body: corpo(!!username) });
    return { postId: criado.post ? criado.post._id : criado._id, marcado: !!username };
  } catch (e) {
    if (!username) throw e;
    // Marcação recusada: publica sem ela (o repost nunca deixa de sair por causa da marcação)
    const criado = await zernio('/posts', apiKey, { method: 'POST', body: corpo(false) });
    return { postId: criado.post ? criado.post._id : criado._id, marcado: false, marcacaoRecusada: String(e.message || e).slice(0, 200) };
  }
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido' });
  const chave = process.env.REPOST_MENCAO_KEY;
  if (!chave || chave.length < 16) return res.status(503).json({ error: 'REPOST_MENCAO_KEY não configurada no Vercel.' });
  if (!mesmaChave(req.headers['x-repost-key'], chave)) return res.status(401).json({ error: 'Não autorizado' });
  const apiKey = process.env.ZERNIO_API_KEY;
  if (!apiKey) return res.status(500).json({ error: 'ZERNIO_API_KEY não configurada no Vercel.' });

  let body;
  try { body = JSON.parse(await readBody(req)); } catch (e) { return res.status(400).json({ error: 'JSON inválido' }); }
  const mid = String(body.mid || '').slice(0, 300);
  const tipo = body.tipo === 'video' ? 'video' : 'image';
  if (!mid || !/^https:\/\//.test(String(body.url || ''))) return res.status(400).json({ error: 'mid e url (https) obrigatórios' });
  const username = usuario(body.username);
  const base = { mid, at: new Date().toISOString(), username: username || null, nome: String(body.nome || '').slice(0, 80) || null, tipo };

  try {
    const estado = await lerEstado();
    if (estado.itens.some((i) => i.mid === mid && (i.status === 'ok' || i.status === 'publicando'))) {
      return res.status(200).json({ ok: true, duplicado: true });
    }
    if (!estado.ativo) {
      await registrar({ ...base, status: 'pausado' });
      return res.status(200).json({ ok: true, status: 'pausado' });
    }
    await registrar({ ...base, status: 'publicando' });

    // Sobe a mídia na Zernio (o link da BotPro serve só para baixar)
    const arquivo = await fetch(body.url, { signal: AbortSignal.timeout(60 * 1000) });
    if (!arquivo.ok) throw new Error('Não consegui baixar a mídia da BotPro (HTTP ' + arquivo.status + ')');
    const contentType = (arquivo.headers.get('content-type') || (tipo === 'video' ? 'video/mp4' : 'image/jpeg')).split(';')[0];
    const bytes = Buffer.from(await arquivo.arrayBuffer());
    const ext = (contentType.split('/')[1] || (tipo === 'video' ? 'mp4' : 'jpg')).replace('jpeg', 'jpg').replace('quicktime', 'mov');
    const presign = await zernio('/media/presign', apiKey, { method: 'POST', body: JSON.stringify({ filename: `mencao-${Date.now()}.${ext}`, contentType }) });
    const put = await fetch(presign.uploadUrl, { method: 'PUT', headers: { 'Content-Type': contentType }, body: bytes, signal: AbortSignal.timeout(60 * 1000) });
    if (!put.ok) throw new Error('Falha ao enviar a mídia para a Zernio (status ' + put.status + ')');

    const r = await publicarStory({ apiKey, mediaUrl: presign.publicUrl, tipo, username });
    await registrar({ ...base, status: 'ok', postId: r.postId, marcado: r.marcado, marcacaoRecusada: r.marcacaoRecusada || null });
    return res.status(200).json({ ok: true, status: 'ok', postId: r.postId, marcado: r.marcado });
  } catch (e) {
    console.error('[repost-mencao]', e);
    try { await registrar({ ...base, status: 'erro', erro: String(e.message || e).slice(0, 300) }); } catch (_) { /* melhor esforço */ }
    return res.status(502).json({ error: e.message || 'Erro ao repostar a menção' });
  }
};
