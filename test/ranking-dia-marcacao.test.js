// Ranking do dia do GymPulse: quando o Instagram recusa uma marcação depois que a Zernio aceitou o Story
// (@ privado ou inexistente), o ranking tem de sair sem as marcações. Zernio e Supabase simulados (sem rede).
const assert = require('assert');
const { Readable } = require('stream');

process.env.GYMPULSE_RANKING_SECRET = 'segredo-de-teste-com-mais-de-16';
process.env.ZERNIO_API_KEY = 'zk';

// Espera de 4s entre as conferências da Zernio: no teste, roda na hora
const timerReal = global.setTimeout;
global.setTimeout = (fn, ms, ...args) => timerReal(fn, 0, ...args);

const handler = require('../api/gympulse-ranking');

// cenario: 'marcacao' = Instagram recusa quando há marcações; 'outro' = falha sem relação com marcação
let cenario = 'marcacao';
let estado = {};
let posts = [];
let contador = 0;
const CHAVE = 'planeta-corpo-dia-2026-11-30';

global.fetch = async (url, opts = {}) => {
  const ok = (body, status = 200) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
  if (url.includes('/rest/v1/painel_gilson_state')) {
    if ((opts.method || 'GET') === 'GET') return ok(estado.log ? [{ value: estado.log }] : []);
    estado.log = JSON.parse(opts.body)[0].value;
    return ok({}, 201);
  }
  if (url.endsWith('/media/presign')) return ok({ uploadUrl: 'https://up.exemplo/x', publicUrl: 'https://cdn.exemplo/ranking.png' });
  if (url === 'https://up.exemplo/x') return ok({});
  if (url.endsWith('/posts') && opts.method === 'POST') {
    const corpo = JSON.parse(opts.body);
    const marcado = !!corpo.platforms[0].platformSpecificData.userTags;
    const post = { id: 'p' + (++contador), marcado };
    posts.push({ ...corpo, id: post.id });
    return ok({ post: { _id: post.id } });
  }
  const verPost = url.match(/\/posts\/(p\d+)$/);
  if (verPost) {
    const post = posts.find((p) => p.id === verPost[1]);
    if (cenario === 'marcacao' && post.platforms[0].platformSpecificData.userTags) {
      return ok({ post: { platforms: [{ platform: 'instagram', status: 'failed', errorMessage: 'Cannot load user with a private profile or invalid username. The following user(s) cannot be accessed: aluna.privada' }] } });
    }
    if (cenario === 'outro') {
      return ok({ post: { platforms: [{ platform: 'instagram', status: 'failed', errorMessage: 'Media could not be processed' }] } });
    }
    return ok({ post: { platforms: [{ platform: 'instagram', status: 'published', platformPostUrl: 'https://instagram.exemplo/p/' + verPost[1] }] } });
  }
  throw new Error('URL inesperada: ' + url);
};

async function chamar(body) {
  const req = Readable.from([JSON.stringify(body)]);
  req.method = 'POST';
  req.headers = { 'x-gympulse-secret': process.env.GYMPULSE_RANKING_SECRET };
  const res = { code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handler(req, res);
  return res;
}

const aluno = (name, instagram, points) => ({ name, instagram, points, calories: 100, minutes: 30, avatarUrl: null, avatarColor: 'hsl(20, 80%, 50%)' });
const corpoDia = () => ({
  version: 1, idempotencyKey: CHAVE, theme: 'gold', tenant: { name: 'Planeta Corpo Club+' },
  weekdayLabel: 'Segunda', dateLabel: '30/11', mode: 'publish',
  students: [aluno('Ana', '@aluna.privada', 900), aluno('Bia', '@bia.ok', 800), aluno('Cris', '@cris.ok', 700)],
});

(async () => {
  // 1. Marcação recusada pelo Instagram depois do aceite: republica sem marcações e o ranking sai
  cenario = 'marcacao'; estado = {}; posts = [];
  const r1 = await chamar(corpoDia());
  assert.strictEqual(r1.code, 200, JSON.stringify(r1.body));
  assert.strictEqual(r1.body.status, 'published');
  assert.strictEqual(posts.length, 2, 'primeiro com marcação, depois sem');
  assert.ok(posts[0].platforms[0].platformSpecificData.userTags, 'primeira tentativa leva as marcações');
  assert.strictEqual(posts[1].platforms[0].platformSpecificData.userTags, undefined, 'republicação sem marcações');
  assert.strictEqual(r1.body.marcados, 0);
  assert.match(r1.body.marcacaoRecusada, /Instagram recusou a marcação/);
  assert.strictEqual(estado.log[CHAVE].status, 'ok');
  assert.strictEqual(estado.log[CHAVE].postId, 'p2', 'o log aponta para o Story que saiu');

  // 2. Falha que não é de marcação: não republica (evita duplicar Story)
  cenario = 'outro'; estado = {}; posts = [];
  const r2 = await chamar(Object.assign(corpoDia(), { idempotencyKey: 'planeta-corpo-dia-2026-12-01' }));
  assert.strictEqual(r2.code, 502);
  assert.strictEqual(r2.body.status, 'failed');
  assert.strictEqual(posts.length, 1, 'sem republicação');
  assert.strictEqual(estado.log['planeta-corpo-dia-2026-12-01'].status, 'error');

  // 3. Sem nenhuma marcação no ranking: publica normal, uma vez só
  cenario = 'marcacao'; estado = {}; posts = [];
  const sem = corpoDia();
  sem.students = sem.students.map((s) => Object.assign({}, s, { instagram: null }));
  sem.idempotencyKey = 'planeta-corpo-dia-2026-11-29';
  const r3 = await chamar(sem);
  assert.strictEqual(r3.code, 200, JSON.stringify(r3.body));
  assert.strictEqual(posts.length, 1);
  assert.strictEqual(r3.body.marcacaoRecusada, null);

  global.setTimeout = timerReal;
  console.log('ranking-dia-marcacao: ok');
})().catch((e) => {
  global.setTimeout = timerReal;
  console.error(e);
  process.exit(1);
});
