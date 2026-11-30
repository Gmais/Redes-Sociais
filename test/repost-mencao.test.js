// Repost de menções (lib/zernio/repost-mencao.js): chave, pausa, marcação do aluno, recusa da marcação
// e menção repetida. Supabase, mídia da BotPro e Zernio simulados (sem rede).
const assert = require('assert');
const { Readable } = require('stream');

process.env.REPOST_MENCAO_KEY = 'chave-de-teste-com-mais-de-16';
process.env.ZERNIO_API_KEY = 'zk';
const handler = require('../lib/zernio/repost-mencao');

const estado = { value: null, recusarMarcacao: false };
const posts = [];
global.fetch = async (url, opts = {}) => {
  const ok = (body, status = 200, headers = {}) => ({
    ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body),
    headers: { get: (h) => headers[h.toLowerCase()] || null }, arrayBuffer: async () => new ArrayBuffer(8),
  });
  if (url.includes('/rest/v1/painel_gilson_state')) {
    if ((opts.method || 'GET') === 'GET') return ok(estado.value ? [{ value: estado.value }] : []);
    estado.value = JSON.parse(opts.body)[0].value;
    return ok({}, 201);
  }
  if (url.startsWith('https://botpro.exemplo/')) return ok({}, 200, { 'content-type': 'image/jpeg' });
  if (url.endsWith('/media/presign')) return ok({ uploadUrl: 'https://up.exemplo/x', publicUrl: 'https://cdn.exemplo/mencao.jpg' });
  if (url === 'https://up.exemplo/x') return ok({});
  if (url.endsWith('/posts')) {
    const corpo = JSON.parse(opts.body);
    if (estado.recusarMarcacao && corpo.platforms[0].platformSpecificData.userTags) return ok({ error: 'Invalid user tag' }, 400);
    posts.push(corpo);
    return ok({ post: { _id: 'p' + posts.length } });
  }
  throw new Error('URL inesperada: ' + url);
};

async function chamar(body, chave = process.env.REPOST_MENCAO_KEY) {
  const req = Readable.from([JSON.stringify(body)]);
  req.method = 'POST';
  req.headers = { 'x-repost-key': chave };
  const res = { code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handler(req, res);
  return res;
}
const mencao = (mid, extra = {}) => Object.assign({ mid, url: 'https://botpro.exemplo/uploads/m.jpg', tipo: 'image', username: '@Fran.Fit', nome: 'Fran' }, extra);

(async () => {
  // 1. Chave errada: recusa
  assert.strictEqual((await chamar(mencao('m0'), 'errada-errada-errada-errada')).code, 401);

  // 2. Publica como Story da Academia marcando o aluno
  const r1 = await chamar(mencao('m1'));
  assert.strictEqual(r1.code, 200, JSON.stringify(r1.body));
  assert.strictEqual(posts.length, 1);
  const ps = posts[0].platforms[0];
  assert.strictEqual(ps.accountId, '6ace80c0a737012bc49cb80c', 'conta da Academia');
  assert.strictEqual(ps.platformSpecificData.contentType, 'story');
  assert.deepStrictEqual(ps.platformSpecificData.userTags, [{ username: 'fran.fit' }]);
  assert.strictEqual(posts[0].mediaItems[0].url, 'https://cdn.exemplo/mencao.jpg', 'mídia sobe na Zernio antes');
  assert.strictEqual(estado.value.itens[0].status, 'ok');

  // 3. Mesma menção de novo: não reposta
  const r2 = await chamar(mencao('m1'));
  assert.strictEqual(r2.body.duplicado, true);
  assert.strictEqual(posts.length, 1);

  // 4. Marcação recusada: publica sem ela
  estado.recusarMarcacao = true;
  const r3 = await chamar(mencao('m2'));
  estado.recusarMarcacao = false;
  assert.strictEqual(r3.code, 200);
  assert.strictEqual(r3.body.marcado, false);
  assert.strictEqual(posts.length, 2);
  assert.strictEqual(posts[1].platforms[0].platformSpecificData.userTags, undefined);

  // 5. Pausado no painel: registra, não publica
  estado.value.ativo = false;
  const r4 = await chamar(mencao('m3'));
  assert.strictEqual(r4.body.status, 'pausado');
  assert.strictEqual(posts.length, 2);
  assert.strictEqual(estado.value.itens[0].status, 'pausado');
  assert.strictEqual(estado.value.ativo, false, 'gravar o histórico não religa');

  console.log('repost-mencao: ok');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
