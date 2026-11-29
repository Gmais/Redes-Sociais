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
  assert.deepStrictEqual(telas.map((t) => t.tela), ['capa', 'beginner', 'amateur', 'professional', 'geral', 'encerramento'], 'níveis, geral por último e o convite');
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
    if (url.endsWith('/posts')) {
      const corpo = JSON.parse(opts.body);
      if (estado.recusarMarcacao && corpo.platforms[0].platformSpecificData.userTags) return ok({ error: 'Invalid user tag' }, 400);
      posts.push(corpo);
      return ok({ post: { _id: 'p' + posts.length } });
    }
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
  assert.ok(r1.body.imagens.beginner.endsWith('-beginner.png'), 'devolve o link de cada tela (WhatsApp do GymPulse)');
  assert.deepStrictEqual(r1.body.postIds, ['p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
  assert.strictEqual(posts.length, 6);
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
  assert.ok(posts[4].mediaItems[0].url.endsWith('-geral.png'), 'o ranking geral vem depois dos níveis');
  assert.ok(posts[5].mediaItems[0].url.endsWith('-encerramento.png'), 'o convite fecha a sequência');

  // 5. Mesma chave de novo: não publica duas vezes
  const r2 = await chamar(base());
  assert.strictEqual(r2.body.duplicate, true);
  assert.strictEqual(posts.length, 6);

  // 6. Modo render: devolve as imagens sem tocar na Zernio
  const r3 = await chamar(base({ idempotencyKey: 'planeta-corpo-mensal-2026-12', month: '2026-12', mode: 'render' }));
  assert.strictEqual(r3.body.variante, 'escuro');
  assert.strictEqual(r3.body.pngs.length, 6);
  assert.strictEqual(posts.length, 6);

  // ── Ranking da semana ──────────────────────────────────────────────────────
  const semana = (extra = {}) => base(Object.assign({
    kind: 'weekly', idempotencyKey: 'planeta-corpo-semanal-2030-01-07', weekStart: '2030-01-07', weekEnd: '2030-01-12', month: undefined,
  }, extra));

  // 7. Validação: a semana começa numa segunda
  assert.strictEqual(M.validarMensal(semana()), null);
  assert.ok(M.validarMensal(semana({ weekStart: '2030-01-08' })), 'weekStart que não é segunda');
  assert.ok(M.validarMensal(semana({ weekEnd: '2030-01-01' })), 'weekEnd antes do início');

  // 8. Rodízio das 4 fotos, semana a semana (30/11/2026 = foto 1)
  assert.deepStrictEqual(['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28', '2026-11-23'].map(M.fotoDaSemana), [1, 2, 3, 4, 1, 4]);

  // 9. Rótulo da semana, inclusive virando o mês
  assert.strictEqual(M.rotuloSemana({ weekStart: '2026-11-23', weekEnd: '2026-11-28' }), '23 a 28 de novembro');
  assert.strictEqual(M.rotuloSemana({ weekStart: '2026-11-30', weekEnd: '2026-12-05' }), '30 de novembro a 5 de dezembro');

  // 10. Telas da semana: mesma sequência, sempre na variante escura (painel sobre a foto)
  const sem = await M.renderRankingMensal(semana());
  assert.strictEqual(sem.variante, 'escuro');
  assert.deepStrictEqual(sem.telas.map((t) => t.tela), ['capa', 'beginner', 'amateur', 'professional', 'geral', 'encerramento']);

  // 11. Publicação da semana: o primeiro Story nunca antes de sábado 12h15 (Brasília); log "semanal"
  const antes = posts.length;
  const r4 = await chamar(semana());
  assert.strictEqual(r4.code, 200, JSON.stringify(r4.body));
  const novos = posts.slice(antes);
  assert.strictEqual(novos.length, 6);
  assert.strictEqual(novos[0].scheduledFor, new Date('2030-01-12T12:15:00-03:00').toISOString(), 'sábado 12h15');
  for (let i = 1; i < novos.length; i++) {
    const intervalo = Date.parse(novos[i].scheduledFor) - Date.parse(novos[i - 1].scheduledFor);
    assert.ok(intervalo >= 240000 && intervalo <= 360000);
  }
  assert.strictEqual(estado.log['planeta-corpo-semanal-2030-01-07'].theme, 'semanal');

  // 12. Reenvio parcial: só as telas que faltam, a partir de agora, mantendo o início original
  const chave = 'planeta-corpo-semanal-2030-01-14';
  estado.log[chave] = { status: 'error', inicio: '2030-01-19T15:15:00.000Z', at: new Date(0).toISOString(),
    feitos: { capa: 'a1', beginner: 'a2', amateur: 'a3', professional: 'a4', geral: 'a5' } };
  const antes2 = posts.length;
  const agora = Date.now();
  const r6 = await chamar(semana({ idempotencyKey: chave, weekStart: '2030-01-14', weekEnd: '2030-01-19' }));
  assert.strictEqual(r6.code, 200, JSON.stringify(r6.body));
  const enviados = posts.slice(antes2);
  assert.strictEqual(enviados.length, 1, 'só o convite que faltava');
  assert.ok(enviados[0].mediaItems[0].url.endsWith('-encerramento.png'));
  assert.deepStrictEqual(r6.body.postIds.slice(0, 5), ['a1', 'a2', 'a3', 'a4', 'a5']);
  assert.strictEqual(estado.log[chave].inicio, '2030-01-19T15:15:00.000Z', 'o início original fica');
  assert.ok(Date.parse(enviados[0].scheduledFor) >= agora, 'agendado a partir de agora');

  // 13. Marcação: alunos com @ válido são marcados na linha do nome; sem @ ou inválido, não
  const comArroba = dez(900).map((a, i) => ({ ...a, instagram: i === 0 ? '@Primeira.Aluna' : i === 2 ? 'nome invalido' : null }));
  const antes3 = posts.length;
  const r7 = await chamar(semana({ idempotencyKey: 'planeta-corpo-semanal-2030-01-21', weekStart: '2030-01-21', weekEnd: '2030-01-26',
    overall: comArroba, levels: [] }));
  assert.strictEqual(r7.code, 200, JSON.stringify(r7.body));
  const geralPost = posts.slice(antes3).find((p) => p.mediaItems[0].url.endsWith('-geral.png'));
  assert.deepStrictEqual(geralPost.platforms[0].platformSpecificData.userTags, [{ username: 'primeira.aluna', x: 0.42, y: 0.266 }]);
  assert.strictEqual(r7.body.marcados, 1);
  const capaPost = posts.slice(antes3).find((p) => p.mediaItems[0].url.endsWith('-capa.png'));
  assert.strictEqual(capaPost.platforms[0].platformSpecificData.userTags, undefined, 'capa sem marcação');

  // 14. Zernio recusa a marcação: o Story sai mesmo assim, sem ela, e o log registra
  estado.recusarMarcacao = true;
  const antes4 = posts.length;
  const r8 = await chamar(semana({ idempotencyKey: 'planeta-corpo-semanal-2030-01-28', weekStart: '2030-01-28', weekEnd: '2030-02-02',
    overall: comArroba, levels: [] }));
  estado.recusarMarcacao = false;
  assert.strictEqual(r8.code, 200, JSON.stringify(r8.body));
  assert.strictEqual(posts.length - antes4, 3, 'capa, geral e convite saíram');
  assert.strictEqual(r8.body.marcados, 0);
  assert.ok(String(r8.body.marcacaoRecusada).includes('Invalid user tag'));

  console.log('ranking-mensal: ok');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
