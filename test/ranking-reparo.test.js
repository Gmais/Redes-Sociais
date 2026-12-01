// Reparo do ranking mensal/semanal: republica sem o @ recusado as telas que falharam por marcação
// (ou as pedidas, ex.: apagadas no Instagram), na ordem das telas. Zernio e Supabase simulados (sem rede).
const assert = require('assert');
const { Readable } = require('stream');

process.env.GYMPULSE_RANKING_SECRET = 'segredo-de-teste-com-mais-de-16';
process.env.ZERNIO_API_KEY = 'zk';

const handler = require('../api/gympulse-ranking');

const CHAVE = 'planeta-corpo-mensal-2026-11';
const ERRO_HADASSA = 'Cannot load user with a private profile or invalid username. The following user(s) cannot be accessed: hadassaalmeidap';
const marca = (username) => ({ username, x: 0.5, y: 0.5 });

// Posts já existentes na Zernio (como o reparo os encontra)
const postsZernio = {
  c1: { status: 'published', ig: 'published', tags: [] },
  b1: { status: 'published', ig: 'published', tags: [] },
  a1: { status: 'published', ig: 'published', tags: [] },
  e1: { status: 'published', ig: 'published', tags: [] },
  pr1: { status: 'failed', ig: 'failed', erro: ERRO_HADASSA, tags: [marca('hadassaalmeidap'), marca('ana.ok')] },
  g1: { status: 'failed', ig: 'failed', erro: ERRO_HADASSA, tags: [marca('hadassaalmeidap'), marca('bia.ok')] },
  en1: { status: 'published', ig: 'published', tags: [] },
};
const urlDe = (id) => 'https://cdn.exemplo/' + id + '.png';

let estado = {};
let criados = [];

function novoLog() {
  estado = {
    log: {
      [CHAVE]: {
        status: 'sent', at: new Date().toISOString(),
        feitos: { capa: 'c1', beginner: 'b1', amateur: 'a1', elite: 'e1', professional: 'pr1', geral: 'g1', encerramento: 'en1' },
        postIds: ['c1', 'b1', 'a1', 'e1', 'pr1', 'g1', 'en1'],
      },
    },
  };
  criados = [];
}

global.fetch = async (url, opts = {}) => {
  const ok = (body, status = 200) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
  if (url.includes('/rest/v1/painel_gilson_state')) {
    if ((opts.method || 'GET') === 'GET') return ok(estado.log ? [{ value: estado.log }] : []);
    estado.log = JSON.parse(opts.body)[0].value;
    return ok({}, 201);
  }
  const verPost = url.match(/\/posts\/([a-z0-9]+)$/);
  if (verPost && (opts.method || 'GET') === 'GET') {
    const p = postsZernio[verPost[1]];
    if (!p) return ok({ error: 'not found' }, 404);
    return ok({
      post: {
        mediaItems: [{ url: urlDe(verPost[1]) }],
        platforms: [{
          platform: 'instagram', status: p.ig, errorMessage: p.erro || null,
          platformSpecificData: { contentType: 'story', userTags: p.tags },
        }],
      },
    });
  }
  if (url.endsWith('/posts') && opts.method === 'POST') {
    const corpo = JSON.parse(opts.body);
    const id = 'n' + (criados.length + 1);
    criados.push({ id, corpo });
    return ok({ post: { _id: id } });
  }
  throw new Error('URL inesperada: ' + url + ' ' + (opts.method || 'GET'));
};

async function chamar(body) {
  const req = Readable.from([JSON.stringify(body)]);
  req.method = 'POST';
  req.headers = { 'x-gympulse-secret': process.env.GYMPULSE_RANKING_SECRET };
  const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handler(req, res);
  return res;
}

const tagsDoCriado = (c) => (c.corpo.platforms[0].platformSpecificData.userTags || []).map((t) => t.username);

(async () => {
  // 1. Automático, só simulação: acha as telas que falharam por marcação, sem publicar nada
  novoLog();
  const r1 = await chamar({ acao: 'reparar', idempotencyKey: CHAVE, dryRun: true });
  assert.strictEqual(r1.code, 200, JSON.stringify(r1.body));
  assert.deepStrictEqual(r1.body.plano.map((p) => p.tela), ['professional', 'geral']);
  assert.deepStrictEqual(r1.body.plano[0].marcacoes, ['ana.ok']);
  assert.deepStrictEqual(r1.body.plano[1].marcacoes, ['bia.ok']);
  assert.ok(r1.body.plano.every((p) => p.temImagem && p.removidas === 1));
  assert.strictEqual(criados.length, 0, 'simulação não publica');

  // 2. Automático: republica professional e geral sem o @ recusado, na ordem das telas, agendadas
  novoLog();
  const r2 = await chamar({ acao: 'reparar', idempotencyKey: CHAVE });
  assert.strictEqual(r2.code, 200, JSON.stringify(r2.body));
  assert.strictEqual(criados.length, 2);
  assert.strictEqual(criados[0].corpo.mediaItems[0].url, urlDe('pr1'));
  assert.strictEqual(criados[1].corpo.mediaItems[0].url, urlDe('g1'));
  assert.deepStrictEqual(tagsDoCriado(criados[0]), ['ana.ok']);
  assert.deepStrictEqual(tagsDoCriado(criados[1]), ['bia.ok']);
  assert.ok(criados.every((c) => c.corpo.scheduledFor), 'agendado');
  assert.ok(Date.parse(criados[0].corpo.scheduledFor) < Date.parse(criados[1].corpo.scheduledFor), 'professional sai antes da geral');
  const log = estado.log[CHAVE];
  assert.strictEqual(log.feitos.professional, 'n1');
  assert.strictEqual(log.feitos.geral, 'n2');
  assert.deepStrictEqual(log.postIds, ['c1', 'b1', 'a1', 'e1', 'n1', 'n2', 'en1']);
  assert.strictEqual(log.reparos.length, 2);

  // 3. Telas pedidas (ex.: CTA apagada no Instagram): republica mesmo publicada, sem o @ indicado
  novoLog();
  const r3 = await chamar({
    acao: 'reparar', idempotencyKey: CHAVE, telas: ['encerramento'], retirar: ['@hadassaalmeidap'],
    legenda: 'Ranking do mês — reenvio', quando: '2099-01-01T12:00:00.000Z',
  });
  assert.strictEqual(r3.code, 200, JSON.stringify(r3.body));
  assert.strictEqual(criados.length, 1);
  assert.strictEqual(criados[0].corpo.mediaItems[0].url, urlDe('en1'));
  assert.strictEqual(criados[0].corpo.platforms[0].platformSpecificData.userTags, undefined, 'sem marcações');
  assert.strictEqual(criados[0].corpo.content, 'Ranking do mês — reenvio', 'legenda nova, para a Zernio não recusar como duplicado');
  assert.strictEqual(criados[0].corpo.scheduledFor, '2099-01-01T12:00:00.000Z', 'primeiro horário informado');
  assert.strictEqual(estado.log[CHAVE].feitos.encerramento, 'n1');

  // 4. Chave que não é de ranking mensal/semanal
  novoLog();
  const r4 = await chamar({ acao: 'reparar', idempotencyKey: 'planeta-corpo-dia-2026-11-30' });
  assert.strictEqual(r4.code, 404);

  // 5. Nada falhou: não publica nada
  novoLog();
  postsZernio.pr1 = { status: 'published', ig: 'published', tags: [] };
  postsZernio.g1 = { status: 'published', ig: 'published', tags: [] };
  const r5 = await chamar({ acao: 'reparar', idempotencyKey: CHAVE });
  assert.strictEqual(r5.body.reparos.length, 0);
  assert.strictEqual(criados.length, 0);

  console.log('ranking-reparo: ok');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
