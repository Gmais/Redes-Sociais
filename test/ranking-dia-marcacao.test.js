// Ranking do dia do GymPulse: quando o Instagram recusa uma marcação depois que a Zernio aceitou o Story
// (@ privado ou inexistente), o ranking tem de sair sem o @ recusado. Zernio e Supabase simulados (sem rede).
const assert = require('assert');
const { Readable } = require('stream');

process.env.GYMPULSE_RANKING_SECRET = 'segredo-de-teste-com-mais-de-16';
process.env.ZERNIO_API_KEY = 'zk';

// Espera de 4s entre as conferências da Zernio: no teste, roda na hora
const timerReal = global.setTimeout;
global.setTimeout = (fn, ms, ...args) => timerReal(fn, 0, ...args);

const handler = require('../api/gympulse-ranking');

// Simulação do Instagram: falha quando alguma marcação está em `recusados`.
// 'outro' = falha sem relação com marcação. `semNomes` = a mensagem não diz quem foi.
let cenario = 'marcacao';
let recusados = [];
let semNomes = false;
let estado = {};
let posts = [];
let contador = 0;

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
    const id = 'p' + (++contador);
    posts.push({ ...corpo, id });
    return ok({ post: { _id: id } });
  }
  const verPost = url.match(/\/posts\/(p\d+)$/);
  if (verPost) {
    const post = posts.find((p) => p.id === verPost[1]);
    const tags = post.platforms[0].platformSpecificData.userTags || [];
    if (cenario === 'outro') {
      return ok({ post: { platforms: [{ platform: 'instagram', status: 'failed', errorMessage: 'Media could not be processed' }] } });
    }
    const alvo = tags.find((t) => recusados.includes(t.username));
    if (cenario === 'marcacao' && alvo) {
      const msg = 'Cannot load user with a private profile or invalid username.' + (semNomes ? '' : ' The following user(s) cannot be accessed: ' + alvo.username);
      return ok({ post: { platforms: [{ platform: 'instagram', status: 'failed', errorMessage: msg }] } });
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

const tagsDe = (post) => (post.platforms[0].platformSpecificData.userTags || []).map((t) => t.username);
const aluno = (name, instagram, points) => ({ name, instagram, points, calories: 100, minutes: 30, avatarUrl: null, avatarColor: 'hsl(20, 80%, 50%)' });
const corpoDia = (chave = 'planeta-corpo-dia-2026-11-30') => ({
  version: 1, idempotencyKey: chave, theme: 'gold', tenant: { name: 'Planeta Corpo Club+' },
  weekdayLabel: 'Segunda', dateLabel: '30/11', mode: 'publish',
  students: [aluno('Ana', '@aluna.privada', 900), aluno('Bia', '@bia.ok', 800), aluno('Cris', '@cris.ok', 700)],
});
const reset = (c = 'marcacao', rec = [], sem = false) => { cenario = c; recusados = rec; semNomes = sem; estado = {}; posts = []; };

(async () => {
  // 1. Um @ recusado: tira só ele e republica com os outros dois
  reset('marcacao', ['aluna.privada']);
  const r1 = await chamar(corpoDia());
  assert.strictEqual(r1.code, 200, JSON.stringify(r1.body));
  assert.strictEqual(r1.body.status, 'published');
  assert.strictEqual(posts.length, 2);
  assert.deepStrictEqual(tagsDe(posts[0]), ['aluna.privada', 'bia.ok', 'cris.ok']);
  assert.deepStrictEqual(tagsDe(posts[1]), ['bia.ok', 'cris.ok'], 'só a aluna recusada sai');
  assert.strictEqual(r1.body.marcados, 2);
  assert.match(r1.body.marcacaoRecusada, /Instagram recusou a marcação.*aluna\.privada/);
  assert.strictEqual(estado.log['planeta-corpo-dia-2026-11-30'].status, 'ok');
  assert.strictEqual(estado.log['planeta-corpo-dia-2026-11-30'].postId, 'p2', 'o log aponta para o Story que saiu');

  // 2. Dois @ recusados em sequência: a segunda republicação tira o outro também
  reset('marcacao', ['aluna.privada', 'bia.ok']);
  const r2 = await chamar(corpoDia('planeta-corpo-dia-2026-11-28'));
  assert.strictEqual(r2.code, 200, JSON.stringify(r2.body));
  assert.strictEqual(posts.length, 3);
  assert.deepStrictEqual(tagsDe(posts[2]), ['cris.ok']);
  assert.strictEqual(r2.body.marcados, 1);

  // 3. Mensagem sem o nome do aluno: republica sem nenhuma marcação
  reset('marcacao', ['aluna.privada'], true);
  const r3 = await chamar(corpoDia('planeta-corpo-dia-2026-11-27'));
  assert.strictEqual(r3.code, 200, JSON.stringify(r3.body));
  assert.strictEqual(posts.length, 2);
  assert.strictEqual(posts[1].platforms[0].platformSpecificData.userTags, undefined);
  assert.strictEqual(r3.body.marcados, 0);

  // 4. Falha que não é de marcação: não republica (evita duplicar Story)
  reset('outro');
  const r4 = await chamar(corpoDia('planeta-corpo-dia-2026-12-01'));
  assert.strictEqual(r4.code, 502);
  assert.strictEqual(r4.body.status, 'failed');
  assert.strictEqual(posts.length, 1, 'sem republicação');
  assert.strictEqual(estado.log['planeta-corpo-dia-2026-12-01'].status, 'error');

  // 5. Sem nenhuma marcação no ranking: publica normal, uma vez só
  reset('marcacao', ['aluna.privada']);
  const sem = corpoDia('planeta-corpo-dia-2026-11-29');
  sem.students = sem.students.map((s) => Object.assign({}, s, { instagram: null }));
  const r5 = await chamar(sem);
  assert.strictEqual(r5.code, 200, JSON.stringify(r5.body));
  assert.strictEqual(posts.length, 1);
  assert.strictEqual(r5.body.marcacaoRecusada, null);

  global.setTimeout = timerReal;
  console.log('ranking-dia-marcacao: ok');
})().catch((e) => {
  global.setTimeout = timerReal;
  console.error(e);
  process.exit(1);
});
