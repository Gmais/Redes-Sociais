// Ranking do mês do GymPulse: validação, variante clara/escura, telas e publicação dos
// Stories em ordem (Zernio e Supabase simulados, sem rede).
const assert = require('assert');
const { Readable } = require('stream');
const M = require('../lib/ranking-mensal');

const aluno = (name, points) => ({ name, points, avatarUrl: null, avatarColor: 'hsl(20, 80%, 50%)' });
const dez = (base) => Array.from({ length: 10 }, (_, i) => aluno('Aluna' + i, base - i));
const base = (extra = {}) => Object.assign({
  version: 1, kind: 'monthly', idempotencyKey: 'planeta-corpo-mensal-2026-11', month: '2026-11', year: 2026,
  monthLabel: 'novembro', tenant: { name: 'Planeta Corpo Club+' }, overall: dez(5000),
  levels: [
    { id: 'beginner', label: 'Beginner', icon: '', students: dez(200) },
    { id: 'amateur', label: 'Amateur', icon: '', students: [aluno('Bia', 300)] },
    { id: 'elite', label: 'Elite', icon: '', students: [] },
    { id: 'professional', label: 'Professional', icon: '', students: dez(1500) },
  ],
}, extra);

(async () => {
  // 1. Validação
  assert.strictEqual(M.validarMensal(base()), null);
  assert.ok(M.validarMensal(base({ month: '2026-13' })), 'mês inválido');
  assert.ok(M.validarMensal(base({ overall: dez(10).slice(0, 2) })), 'menos de 3 alunos no geral');
  assert.ok(M.validarMensal(base({ overall: [aluno('X', NaN), aluno('Y', 1), aluno('Z', 1)] })), 'pontos inválidos');
  assert.ok(M.validarMensal(base({ variant: 'azul' })), 'variante desconhecida');

  // 1b. Nome do cadastro em maiúsculas fica com a inicial maiúscula
  assert.strictEqual(M.nomeBonito('FRANCISCA'), 'Francisca');
  assert.strictEqual(M.nomeBonito('ANA B.'), 'Ana B.');
  assert.strictEqual(M.nomeBonito('JOÃO'), 'João');

  // 2. Variante alterna por mês (ímpar clara, par escura) e pode ser forçada
  assert.strictEqual(M.variantePara({ month: '2026-11' }), 'claro');
  assert.strictEqual(M.variantePara({ month: '2026-12' }), 'escuro');
  assert.strictEqual(M.variantePara({ month: '2026-12', variant: 'claro' }), 'claro');

  // 3. Telas na ordem dos Stories; nível vazio não vira Story
  const { variante, telas } = await M.renderRankingMensal(base());
  assert.strictEqual(variante, 'claro');
  assert.deepStrictEqual(telas.map((t) => t.tela), ['capa', 'geral', 'beginner', 'amateur', 'professional']);
  telas.forEach((t) => {
    assert.strictEqual(t.png.slice(1, 4).toString(), 'PNG');
    assert.strictEqual(t.png.readUInt32BE(16), 1080);
    assert.strictEqual(t.png.readUInt32BE(20), 1920);
  });

  // 4. Publicação: sobe as telas e agenda um Story por tela, de 4 a 6 minutos entre eles, na ordem
  const estado = {};
  const posts = [];
  global.fetch = async (url, opts = {}) => {
    const ok = (body, status = 200) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
    if (url.includes('/rest/v1/painel_gilson_state')) {
      if ((opts.method || 'GET') === 'GET') return ok(estado.log ? [{ value: estado.log }] : []);
      estado.log = JSON.parse(opts.body)[0].value;
      return ok({}, 201);
    }
    if (url.endsWith('/media/presign')) return ok({ uploadUrl: 'https://up.exemplo/x', publicUrl: 'https://cdn.exemplo/' + JSON.parse(opts.body).filename });
    if (url === 'https://up.exemplo/x') return ok({});
    if (url.endsWith('/posts')) { posts.push(JSON.parse(opts.body)); return ok({ post: { _id: 'p' + posts.length } }); }
    throw new Error('URL inesperada: ' + url);
  };
  process.env.GYMPULSE_RANKING_SECRET = 'segredo';
  process.env.ZERNIO_API_KEY = 'zk';
  const handler = require('../api/gympulse-ranking');
  const chamar = async (body) => {
    const req = Readable.from([JSON.stringify(body)]);
    req.method = 'POST';
    req.headers = { 'x-gympulse-secret': 'segredo' };
    const res = { code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
    await handler(req, res);
    return res;
  };

  const r1 = await chamar(base());
  assert.strictEqual(r1.code, 200, JSON.stringify(r1.body));
  assert.strictEqual(r1.body.status, 'sent');
  assert.deepStrictEqual(r1.body.postIds, ['p1', 'p2', 'p3', 'p4', 'p5']);
  assert.strictEqual(posts.length, 5);
  posts.forEach((p) => {
    assert.strictEqual(p.platforms[0].platformSpecificData.contentType, 'story');
    assert.strictEqual(p.platforms[0].accountId, '6ace80c0a737012bc49cb80c', 'conta da Academia');
  });
  const horarios = posts.map((p) => Date.parse(p.scheduledFor));
  for (let i = 1; i < horarios.length; i++) {
    const intervalo = horarios[i] - horarios[i - 1];
    assert.ok(intervalo >= 240000 && intervalo <= 360000, 'de 4 a 6 minutos entre os Stories: ' + intervalo);
    assert.strictEqual(intervalo % 1000, 0, 'em segundos inteiros');
  }
  assert.ok(posts[0].mediaItems[0].url.endsWith('-capa.png'), 'a capa vai primeiro');

  // 5. Mesma chave de novo: não publica duas vezes
  const r2 = await chamar(base());
  assert.strictEqual(r2.body.duplicate, true);
  assert.strictEqual(posts.length, 5);

  // 6. Modo render: devolve as imagens sem tocar na Zernio
  const r3 = await chamar(base({ idempotencyKey: 'planeta-corpo-mensal-2026-12', month: '2026-12', mode: 'render' }));
  assert.strictEqual(r3.body.variante, 'escuro');
  assert.strictEqual(r3.body.pngs.length, 5);
  assert.strictEqual(posts.length, 5);

  console.log('ranking-mensal: ok');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
