// Programação no servidor: cria a semana e agenda na Zernio. Supabase e Zernio simulados (sem rede).
const assert = require('assert');
const S = require('../lib/programacao-servidor.js');

(async () => {

const ENV = {
  SUPABASE_URL: 'https://exemplo.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service',
  ZERNIO_API_KEY: 'chave-zernio', ZERNIO_API_KEY_GYMPULSE: 'chave-gympulse'
};
const ZERNIO = 'https://zernio.com/api/v1/posts';
const CONTA_ACADEMIA = '6ace80c0a737012bc49cb80c';

// Banco simulado: linhas do painel_gilson_state, a RPC merge_panel_state (união por id) e a Zernio.
function criarBanco(estado = {}, respostasZernio = []) {
  const linhas = JSON.parse(JSON.stringify(estado));
  const zernio = [];
  let n = 0;
  const resposta = (status, texto) => ({
    ok: status >= 200 && status < 300, status, text: async () => texto, json: async () => JSON.parse(texto)
  });
  const f = async (url, opts = {}) => {
    const metodo = opts.method || 'GET';
    const corpo = opts.body ? JSON.parse(opts.body) : undefined;
    if (url.startsWith(ZERNIO)) {
      zernio.push({ headers: opts.headers, corpo, metodo, url });
      const r = respostasZernio.length ? respostasZernio.shift() : { status: 200, body: { post: { _id: 'zp' + (++n) } } };
      return resposta(r.status, JSON.stringify(r.body));
    }
    if (url.endsWith('/rest/v1/rpc/merge_panel_state')) {
      Object.keys(corpo.patches).forEach((k) => {
        // "deleted" é lista: o banco faz a união sem repetir (setup_instagran_supabase.sql)
        if (k === 'deleted') linhas[k] = Array.from(new Set([].concat(linhas[k] || [], corpo.patches[k])));
        else linhas[k] = Object.assign({}, linhas[k] || {}, corpo.patches[k]);
      });
      return resposta(200, '');
    }
    if (url.includes('/rest/v1/painel_gilson_state')) {
      if (metodo === 'GET') {
        const chaves = url.split('key=in.(')[1].split(')')[0].split(',');
        return resposta(200, JSON.stringify(chaves.filter((k) => k in linhas).map((k) => ({ key: k, value: linhas[k] }))));
      }
      corpo.forEach((l) => { linhas[l.key] = l.value; });
      return resposta(201, '');
    }
    throw new Error('URL inesperada no teste: ' + url);
  };
  return { f, linhas, zernio };
}

const ID = 'ac_prog_promo_20261123';
const DOMINGO = Date.parse('2026-11-22T11:30:00Z'); // 22/11, 08:30 em Brasília
const SEGUNDA = Date.parse('2026-11-23T11:30:00Z'); // 23/11, 08:30 em Brasília
const SEGUNDA_30 = Date.parse('2026-11-30T11:30:00Z');
const VARIANTE = { id: 'a', titulo: 'Semana 1', texto: 'Texto da semana 1', imagem: 'https://img.exemplo.com/a.jpg' };
const SEM_CRIAR = { criados: 0, agendados: 0, erros: 0, sem_dados: 0, sem_chave: 0, pendentes_proxima_execucao: 0, aguardando: 0, trocados: 0, empresa_errada: 0, cancelados: 0, programacao_excluida: 0 };

function regra(extra = {}) {
  return Object.assign({
    id: 'promo', nome: 'Promoção', empresa: 'academia', dias: [1], hora: '09:00', formato: 'Post',
    pularFeriados: true, ativa: true, gerados: {}, proximo: 0, variantes: [VARIANTE]
  }, extra);
}
const PROG = (r) => ({ programacao: { regras: [r], feriadosExtras: [] } });
// Programação que existe mas não gera card novo (o teste traz os cards prontos)
const EXISTE = (id, empresa) => ({ regras: [regra({ id, empresa, dias: [] })], feriadosExtras: [] });

// 1. Data no fuso de Brasília
assert.strictEqual(S.hojeBR(DOMINGO), '2026-11-22');
assert.strictEqual(S.hojeBR(Date.parse('2026-11-23T02:30:00Z')), '2026-11-22', 'às 23h30 de Brasília ainda é o dia anterior');

// 2. Card no mesmo formato que o painel grava (sem id, com a ficha de formato)
{
  const card = S.cardDaProgramacao(regra(), { data: '2026-11-23', variante: VARIANTE, cardId: ID });
  assert.deepStrictEqual(Object.keys(card), ['date', 'time', 'format', 'title', 'texto', 'secoes']);
  assert.strictEqual(card.time, '09h00');
  assert.ok(card.secoes[0].conteudo.includes('Post Feed Instagram'));
}

// 3. Primeira execução: cria o card da segunda, grava e agenda na Zernio no horário de Brasília
{
  const banco = criarBanco(PROG(regra()));
  const r = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: DOMINGO, pausa: 0 });
  assert.deepStrictEqual(r, Object.assign({}, SEM_CRIAR, { criados: 1, agendados: 1 }));
  const card = banco.linhas.edits[ID];
  assert.ok(card, 'card gravado em edits');
  assert.strictEqual(card.id, undefined, 'o card não leva id, como no painel');
  assert.strictEqual(card.title, 'Semana 1');
  assert.strictEqual(banco.linhas.images[ID].zernioUrl, VARIANTE.imagem);
  assert.strictEqual(banco.linhas.programacao.regras[0].proximo, 1);
  assert.strictEqual(banco.linhas.programacao.regras[0].gerados['2026-11-23'], ID);
  assert.strictEqual(banco.zernio.length, 1);
  const envio = banco.zernio[0];
  assert.strictEqual(envio.headers.Authorization, 'Bearer chave-zernio');
  assert.strictEqual(envio.corpo.content, 'Texto da semana 1');
  assert.deepStrictEqual(envio.corpo.mediaItems, [{ type: 'image', url: VARIANTE.imagem }]);
  assert.deepStrictEqual(envio.corpo.platforms, [{ platform: 'instagram', accountId: CONTA_ACADEMIA }]);
  assert.strictEqual(envio.corpo.scheduledFor, '2026-11-23T12:00:00.000Z', '09h00 de Brasília = 12h UTC');
  assert.strictEqual(envio.corpo.timezone, 'America/Sao_Paulo');
  assert.strictEqual(banco.linhas.published[ID].status, 'sent');
  assert.strictEqual(banco.linhas.published[ID].postId, 'zp1');

  // 4. Rodar de novo no dia seguinte: nada novo e nada reenviado
  const r2 = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: SEGUNDA, pausa: 0 });
  assert.deepStrictEqual(r2, SEM_CRIAR);
  assert.strictEqual(banco.zernio.length, 1, 'o mesmo post não é agendado duas vezes');

  // 5. Na segunda seguinte cria e agenda a próxima semana, e a sequência continua
  const r3 = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: SEGUNDA_30, pausa: 0 });
  assert.strictEqual(r3.criados, 1);
  assert.strictEqual(r3.agendados, 1);
  assert.strictEqual(banco.zernio.length, 2);
  assert.strictEqual(banco.linhas.programacao.regras[0].proximo, 2);
}

// 6. Sem imagem: não vai à Zernio; quando a imagem chega, a execução seguinte agenda
{
  const banco = criarBanco(PROG(regra({ variantes: [{ id: 'b', titulo: 'Sem foto', texto: 'Texto' }] })));
  const r1 = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: DOMINGO, pausa: 0 });
  assert.deepStrictEqual(r1, Object.assign({}, SEM_CRIAR, { criados: 1, sem_dados: 1 }));
  assert.strictEqual(banco.zernio.length, 0);
  banco.linhas.images = Object.assign({}, banco.linhas.images, {
    [ID]: { status: 'ok', zernioUrl: 'https://img.exemplo.com/b.jpg', zernioStatus: 'ok' }
  });
  const r2 = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: SEGUNDA, pausa: 0 });
  assert.strictEqual(r2.agendados, 1);
  assert.strictEqual(banco.zernio.length, 1);
}

// 7. Zernio recusa: fica como erro no card e não é reenviado sozinho
{
  const banco = criarBanco(PROG(regra()), [{ status: 400, body: { error: 'media URL inválida' } }]);
  const r1 = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: DOMINGO, pausa: 0 });
  assert.strictEqual(r1.erros, 1);
  assert.strictEqual(banco.linhas.published[ID].status, 'error');
  assert.ok(banco.linhas.published[ID].errorMsg.includes('media URL inválida'));
  await S.gerarEAgendar({ env: ENV, f: banco.f, agora: SEGUNDA, pausa: 0 });
  assert.strictEqual(banco.zernio.length, 1, 'erro não é reenviado sozinho');
}

// 8. Queda no meio do envio: card marcado como "publishing" não é enviado de novo
{
  const banco = criarBanco(Object.assign(PROG(regra()), {
    published: { [ID]: { status: 'publishing', startedAt: '2026-11-22T11:00:00.000Z' } }
  }));
  const r = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: DOMINGO, pausa: 0 });
  assert.strictEqual(r.agendados, 0);
  assert.strictEqual(banco.zernio.length, 0);
}

// 9. Card apagado pela pessoa não é criado nem agendado
{
  const banco = criarBanco(Object.assign(PROG(regra()), { deleted: [ID] }));
  const r = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: DOMINGO, pausa: 0 });
  assert.strictEqual(r.criados, 0);
  assert.strictEqual(r.agendados, 0);
  assert.strictEqual(banco.zernio.length, 0);
  assert.strictEqual(banco.linhas.edits, undefined, 'nada gravado para o card apagado');
}

// 10. Sem a chave da conta no Vercel: não marca nada e avisa
{
  const banco = criarBanco(PROG(regra()));
  const r = await S.gerarEAgendar({ env: Object.assign({}, ENV, { ZERNIO_API_KEY: '' }), f: banco.f, agora: DOMINGO, pausa: 0 });
  assert.strictEqual(r.sem_chave, 1);
  assert.strictEqual(banco.linhas.published, undefined);
  assert.strictEqual(banco.zernio.length, 0);
}

// 11. Estouro do tempo da rota: o que sobra fica para a próxima execução
{
  const banco = criarBanco(PROG(regra()));
  const r = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: DOMINGO, pausa: 0, orcamentoMs: -1 });
  assert.strictEqual(r.pendentes_proxima_execucao, 1);
  assert.strictEqual(banco.zernio.length, 0);
}

// 12. Story vai como story; vídeo vai como vídeo; cada empresa usa a sua conta e a sua chave
{
  const banco = criarBanco();
  await S.agendarNaZernio({
    empresa: 'sorveteria', card: { date: '2026-11-23', time: '18h00', format: 'Story', texto: 'Oi' },
    imagem: 'https://x.exemplo.com/v.mp4', env: ENV, f: banco.f, agora: DOMINGO
  });
  const e = banco.zernio[0].corpo;
  assert.strictEqual(e.mediaItems[0].type, 'video');
  assert.deepStrictEqual(e.platforms[0], {
    platform: 'instagram', accountId: '6a3916335f7d1751ab4afbe3', platformSpecificData: { contentType: 'story' }
  });
  assert.strictEqual(banco.zernio[0].headers.Authorization, 'Bearer chave-zernio');
}
{
  const banco = criarBanco();
  await S.agendarNaZernio({
    empresa: 'gympulse', card: { date: '2026-11-23', time: '10h00', format: 'Post', texto: 'Oi' },
    imagem: 'https://x.exemplo.com/a.jpg', env: ENV, f: banco.f, agora: DOMINGO
  });
  assert.strictEqual(banco.zernio[0].headers.Authorization, 'Bearer chave-gympulse');
  assert.strictEqual(banco.zernio[0].corpo.scheduledFor, '2026-11-23T13:00:00.000Z');
}

// 12b. Imagem permanente (Storage do painel) é copiada para a Zernio na hora de agendar
{
  const chamadas = [];
  const PERM = 'https://ggphrgfgckpsspbsguhp.supabase.co/storage/v1/object/public/programacao/sorveteria/1_a.png';
  const f = async (url, opts = {}) => {
    chamadas.push(url);
    const resp = (body, status = 200, tipo) => ({ ok: status < 300, status, json: async () => body, arrayBuffer: async () => new ArrayBuffer(4), headers: { get: () => tipo || null } });
    if (url === PERM) return resp({}, 200, 'image/png');
    if (url.endsWith('/media/presign')) return resp({ uploadUrl: 'https://up.exemplo/x', publicUrl: 'https://media.zernio.com/temp/novo.png' });
    if (url === 'https://up.exemplo/x') return resp({});
    if (url === ZERNIO) { chamadas.corpo = JSON.parse(opts.body); return resp({ post: { _id: 'p1' } }); }
    throw new Error('URL inesperada ' + url);
  };
  const r = await S.agendarNaZernio({ empresa: 'sorveteria', card: { date: '2026-11-23', time: '10h00', format: 'Story', texto: '' }, imagem: PERM, env: ENV, f, agora: DOMINGO });
  assert.strictEqual(r.status, 'sent');
  assert.strictEqual(chamadas.corpo.mediaItems[0].url, 'https://media.zernio.com/temp/novo.png', 'posta a cópia nova, não o link permanente');
  // Imagem sumiu do Storage: erro claro, sem chamar /posts
  const f404 = async (url) => ({ ok: false, status: 404, json: async () => ({}), headers: { get: () => null } });
  const r2 = await S.agendarNaZernio({ empresa: 'sorveteria', card: { date: '2026-11-23', time: '10h00', format: 'Story' }, imagem: PERM, env: ENV, f: f404, agora: DOMINGO });
  assert.strictEqual(r2.status, 'error');
  assert.ok(/Storage/.test(r2.errorMsg));
}

// 12c. Card com erro e imagem trocada no painel (reagendar: true) volta para a fila
{
  const banco = criarBanco({
    ...PROG({ id: 'promo', nome: 'Promo', empresa: 'academia', ativa: true, dias: [1], hora: '10:00', formato: 'Post', gerados: { '2026-11-23': ID }, proximo: 1, variantes: [VARIANTE] }),
    edits: { [ID]: { date: '2026-11-23', time: '10h00', format: 'Post', title: 'Semana 1', texto: 'x' } },
    images: { [ID]: { status: 'ok', zernioUrl: 'https://img.exemplo.com/nova.jpg' } },
    published: { [ID]: { status: 'error', reagendar: true, errorMsg: 'Imagem trocada' } }
  });
  const res = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: DOMINGO, pausa: 0 });
  assert.strictEqual(res.agendados, 1);
  assert.strictEqual(banco.linhas.published[ID].status, 'sent');
}

// 13. Só agenda hoje e amanhã: card de 29/11 espera até 28/11 (dia anterior)
{
  const ID29 = 'ac_prog_promo_20261129';
  const card29 = { date: '2026-11-29', time: '09h00', format: 'Post', title: 'Dom', texto: 'Texto', secoes: [] };
  const banco = criarBanco({
    programacao: EXISTE('promo', 'academia'),
    edits: { [ID29]: card29 },
    images: { [ID29]: { status: 'ok', zernioUrl: 'https://img.exemplo.com/c.jpg', zernioStatus: 'ok' } }
  });
  const r1 = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: DOMINGO, pausa: 0 });
  assert.strictEqual(r1.aguardando, 1, 'card de 29/11 ainda não é agendado no dia 22');
  assert.strictEqual(banco.zernio.length, 0);
  const r2 = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: Date.parse('2026-11-28T11:30:00Z'), pausa: 0 });
  assert.strictEqual(r2.agendados, 1, 'no dia 28 (sábado) o card de 29/11 é agendado');
  assert.strictEqual(banco.zernio.length, 1);
  assert.strictEqual(banco.zernio[0].corpo.scheduledFor, '2026-11-29T12:00:00.000Z');
}

// 14. Card só com imagem (sem texto) é agendado, com legenda vazia
{
  const ID_SEM_TEXTO = 'so_prog_promo_20261123';
  const banco = criarBanco({
    programacao: EXISTE('promo', 'sorveteria'),
    edits: { [ID_SEM_TEXTO]: { date: '2026-11-23', time: '09h00', format: 'Story', title: 'Só imagem', texto: '', secoes: [] } },
    images: { [ID_SEM_TEXTO]: { status: 'ok', zernioUrl: 'https://img.exemplo.com/s.jpg', zernioStatus: 'ok' } }
  });
  const r = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: DOMINGO, pausa: 0 });
  assert.strictEqual(r.agendados, 1, 'card sem texto é agendado');
  assert.strictEqual(r.sem_dados, 0);
  assert.strictEqual(banco.zernio.length, 1);
  assert.strictEqual(banco.zernio[0].corpo.content, '');
  assert.deepStrictEqual(banco.zernio[0].corpo.platforms[0].platformSpecificData, { contentType: 'story' });
}

// 15. Recusa de conteúdo repetido: espera o igual anterior sair (24h) e então reenvia sozinho
const Programacao_AVISO = require('../programacao.js').AVISO_REPETIDO;
{
  const ID_ANTES = 'so_prog_dom_20261122';
  const ID_DEPOIS = 'so_prog_dom_20261129';
  const URL = 'https://img.exemplo.com/igual.jpg';
  const cardDom = (date) => ({ date, time: '10h00', format: 'Story', title: 'Domingo', texto: '', secoes: [] });
  const banco = criarBanco({
    programacao: EXISTE('dom', 'sorveteria'),
    edits: { [ID_ANTES]: cardDom('2026-11-22'), [ID_DEPOIS]: cardDom('2026-11-29') },
    images: { [ID_ANTES]: { status: 'ok', zernioUrl: URL }, [ID_DEPOIS]: { status: 'ok', zernioUrl: URL } },
    published: {
      // o igual anterior saiu no sábado 28/11 às 06h de Brasília (09h UTC)
      [ID_ANTES]: { status: 'ok', scheduledFor: '2026-11-28T09:00:00.000Z' },
      [ID_DEPOIS]: { status: 'error', errorMsg: 'Zernio recusou: This exact content is already scheduled, publishing, or was posted to this account within the last 24 hours.' }
    }
  });
  // Sábado 28/11 12h UTC: o de domingo já entra na janela (amanhã), mas o igual saiu há 3h
  const r1 = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: Date.parse('2026-11-28T12:00:00Z'), pausa: 0 });
  assert.strictEqual(r1.aguardando, 1);
  assert.strictEqual(banco.zernio.length, 0, 'não reenvia enquanto o igual está nas últimas 24h');
  assert.strictEqual(banco.linhas.published[ID_DEPOIS].errorMsg, Programacao_AVISO, 'o card mostra o aviso claro');
  // Domingo 29/11 09h30 UTC (06h30 de Brasília): passaram 24h30, o card recusado é reenviado e vira "sent"
  const r2 = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: Date.parse('2026-11-29T09:30:00Z'), pausa: 0 });
  assert.strictEqual(r2.agendados, 1, 'a recusa de repetido é tentada de novo');
  assert.strictEqual(banco.zernio.length, 1);
  assert.strictEqual(banco.linhas.published[ID_DEPOIS].status, 'sent');
}

// 16. Duas ocorrências iguais pendentes: só a mais cedo vai; a outra espera
{
  const URL = 'https://img.exemplo.com/diaria.jpg';
  const card = (date) => ({ date, time: '10h00', format: 'Story', title: 'Diária', texto: '', secoes: [] });
  const banco = criarBanco({
    programacao: EXISTE('d', 'sorveteria'),
    edits: { so_prog_d_20261124: card('2026-11-24'), so_prog_d_20261123: card('2026-11-23') },
    images: { so_prog_d_20261124: { status: 'ok', zernioUrl: URL }, so_prog_d_20261123: { status: 'ok', zernioUrl: URL } }
  });
  const r = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: Date.parse('2026-11-23T03:30:00Z'), pausa: 0 });
  assert.strictEqual(r.agendados, 1);
  assert.strictEqual(r.aguardando, 1);
  assert.strictEqual(banco.zernio[0].corpo.scheduledFor, '2026-11-23T13:00:00.000Z', 'a de 23/11 vai primeiro');
  assert.strictEqual(banco.linhas.published.so_prog_d_20261124, undefined, 'a de 24/11 nem foi marcada como erro');
}

// 17. Data marcada como gerada mas sem card no banco: o servidor recria e agenda
{
  const ID_PERDIDO = 'ac_prog_promo_20261130';
  const B = { id: 'b', titulo: 'Semana 2', texto: 'Texto 2', imagem: 'https://img.exemplo.com/b.jpg' };
  const r = regra({ variantes: [VARIANTE, B], gerados: { '2026-11-23': ID, '2026-11-30': ID_PERDIDO }, proximo: 2 });
  const banco = criarBanco(Object.assign(PROG(r), {
    edits: { [ID]: S.cardDaProgramacao(r, { data: '2026-11-23', variante: VARIANTE }) },
    published: { [ID]: { status: 'ok', scheduledFor: '2026-11-23T12:00:00.000Z' } }
  }));
  const res = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: Date.parse('2026-11-29T11:30:00Z'), pausa: 0 });
  assert.strictEqual(res.criados, 1, 'o card perdido é recriado');
  assert.strictEqual(banco.linhas.edits[ID_PERDIDO].title, 'Semana 2', 'com a opção que era dele');
  assert.strictEqual(banco.linhas.images[ID_PERDIDO].zernioUrl, B.imagem);
  assert.strictEqual(res.agendados, 1, 'e agendado, por ser amanhã');
  assert.strictEqual(banco.linhas.programacao.regras[0].proximo, 2, 'o rodízio não anda');

  // Card apagado de propósito não volta
  const banco2 = criarBanco(Object.assign(PROG(r), { edits: {}, deleted: [ID_PERDIDO] }));
  const res2 = await S.gerarEAgendar({ env: ENV, f: banco2.f, agora: Date.parse('2026-11-29T11:30:00Z'), pausa: 0 });
  assert.strictEqual(res2.criados, 0, 'card apagado não é recriado');
}

// 18. Programação mudou de Academia para Sorveteria: o card futuro com prefixo "ac" é cancelado na
//     conta da Academia, passa para "so" (mantendo o texto editado) e é agendado na Sorveteria.
{
  const ANTIGO = 'ac_prog_dom_20261129';
  const NOVO = 'so_prog_dom_20261129';
  const r = regra({ id: 'dom', nome: 'Domingo Açaí', empresa: 'sorveteria', dias: [0], hora: '11:30', formato: 'Story',
    gerados: { '2026-11-29': ANTIGO }, proximo: 1 });
  const banco = criarBanco(Object.assign(PROG(r), {
    edits: { [ANTIGO]: { date: '2026-11-29', time: '11h30', format: 'Story', title: 'Açaí 1', texto: 'editado', secoes: [] } },
    images: { [ANTIGO]: { status: 'ok', zernioUrl: 'https://img.exemplo.com/acai.jpg' } },
    published: { [ANTIGO]: { status: 'sent', postId: 'zAntigo', scheduledFor: '2026-11-29T14:30:00.000Z' } }
  }));
  const res = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: Date.parse('2026-11-29T12:00:00Z'), pausa: 0 });
  assert.strictEqual(res.trocados, 1);
  assert.strictEqual(banco.zernio[0].corpo, undefined, 'primeiro a Zernio recebe o cancelamento (DELETE, sem corpo)');
  assert.strictEqual(banco.linhas.published[ANTIGO].status, 'error');
  assert.ok(Object.values(banco.linhas.deleted).includes(ANTIGO), 'card antigo apagado');
  assert.strictEqual(banco.linhas.edits[NOVO].texto, 'editado', 'o card novo mantém o texto editado');
  assert.strictEqual(banco.linhas.programacao.regras[0].gerados['2026-11-29'], NOVO);
  assert.strictEqual(res.agendados, 1, 'o card novo é agendado');
  assert.deepStrictEqual(banco.zernio[1].corpo.platforms[0].accountId, '6a3916335f7d1751ab4afbe3', 'na conta da Sorveteria');
}

// 19. Se a Zernio não cancela, nada é trocado e o card antigo não é reagendado
{
  const ANTIGO = 'ac_prog_dom_20261129';
  const r = regra({ id: 'dom', nome: 'Domingo Açaí', empresa: 'sorveteria', dias: [0], hora: '11:30', formato: 'Story',
    gerados: { '2026-11-29': ANTIGO }, proximo: 1 });
  const banco = criarBanco(Object.assign(PROG(r), {
    edits: { [ANTIGO]: { date: '2026-11-29', time: '11h30', format: 'Story', title: 'Açaí 1', texto: '', secoes: [] } },
    images: { [ANTIGO]: { status: 'ok', zernioUrl: 'https://img.exemplo.com/acai.jpg' } },
    published: { [ANTIGO]: { status: 'sent', postId: 'zAntigo', scheduledFor: '2026-11-29T14:30:00.000Z' } }
  }), [{ status: 500, body: { error: 'fora do ar' } }]);
  const res = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: Date.parse('2026-11-29T12:00:00Z'), pausa: 0 });
  assert.strictEqual(res.trocados, 0);
  assert.strictEqual(res.erros, 1);
  assert.strictEqual(banco.linhas.programacao.regras[0].gerados['2026-11-29'], ANTIGO, 'a data continua com o card antigo para tentar de novo');
  assert.strictEqual(banco.zernio.length, 1, 'só a tentativa de cancelar');
  assert.ok(banco.linhas.published[ANTIGO].cancelErro.includes('fora do ar'));
}

// 20. Trava: card "ac" de programação da Sorveteria com erro antigo nunca é agendado
{
  const ANTIGO = 'ac_prog_dom_20261130';
  const r = regra({ id: 'dom', empresa: 'sorveteria', dias: [5], gerados: {}, proximo: 0 });
  const banco = criarBanco(Object.assign(PROG(r), {
    edits: { [ANTIGO]: { date: '2026-11-30', time: '10h00', format: 'Story', title: 'x', texto: '', secoes: [] } },
    images: { [ANTIGO]: { status: 'ok', zernioUrl: 'https://img.exemplo.com/x.jpg' } },
    published: { [ANTIGO]: { status: 'error', errorMsg: 'Zernio recusou: This exact content is already scheduled, publishing, or was posted to this account within the last 24 hours.' } }
  }));
  const res = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: Date.parse('2026-11-29T12:00:00Z'), pausa: 0 });
  assert.strictEqual(res.empresa_errada, 1);
  assert.strictEqual(banco.zernio.length, 0);
}

// 21. Card apagado no painel com post ainda agendado: o cron cancela na Zernio da conta do card
{
  const APAGADO = 'ac_prog_dom_20261129';
  const banco = criarBanco({
    programacao: { regras: [], feriadosExtras: [] },
    deleted: [APAGADO, 'so_velho_1'],
    published: {
      [APAGADO]: { status: 'sent', postId: 'zFuturo', scheduledFor: '2026-11-29T14:30:00.000Z' },
      so_velho_1: { status: 'sent', postId: 'zPassado', scheduledFor: '2026-11-20T14:30:00.000Z' }
    }
  });
  const res = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: Date.parse('2026-11-29T12:30:00Z'), pausa: 0 });
  assert.strictEqual(res.cancelados, 1, 'só o agendamento futuro é cancelado');
  assert.strictEqual(banco.zernio.length, 1);
  assert.strictEqual(banco.zernio[0].headers.Authorization, 'Bearer chave-zernio');
  assert.strictEqual(banco.linhas.published[APAGADO].status, 'error');
  assert.ok(banco.linhas.published[APAGADO].errorMsg.includes('apagado'));
  assert.strictEqual(banco.linhas.published.so_velho_1.status, 'sent', 'post que já passou não é tocado');
}

// 22. Programação excluída ("Blue Week" depois de acabar): o agendado futuro é cancelado na Zernio e o
//     card apagado; o futuro sem envio é apagado; o publicado e o de dia passado ficam no histórico.
{
  const BW = (d) => 'so_prog_blue_202612' + d;
  const card = (date) => ({ date, time: '10h00', format: 'Story', title: 'Blue', texto: '' });
  const img = { status: 'ok', zernioUrl: 'https://img.exemplo.com/blue.png', zernioStatus: 'ok' };
  const estado = {
    programacao: { regras: [regra()], feriadosExtras: [] },
    edits: { [BW('04')]: card('2026-12-04'), [BW('03')]: card('2026-12-03'), [BW('07')]: card('2026-12-07'), [BW('08')]: card('2026-12-08'), [BW('05')]: card('2026-12-05') },
    images: { [BW('04')]: img, [BW('03')]: img, [BW('07')]: img, [BW('05')]: img },
    published: {
      [BW('04')]: { status: 'ok', scheduledFor: '2026-12-04T13:00:00.000Z' },
      [BW('07')]: { status: 'sent', postId: 'zBlue07', scheduledFor: '2026-12-07T13:00:00.000Z' }
    },
    deleted: []
  };
  const SEXTA = Date.parse('2026-12-04T14:00:00Z'); // 11h em Brasília
  const banco = criarBanco(estado, [{ status: 200, body: {} }]);
  const res = await S.gerarEAgendar({ env: ENV, f: banco.f, agora: SEXTA, pausa: 0 });
  const apagados = Object.values(banco.linhas.deleted);
  assert.strictEqual(res.cancelados, 1, 'só o agendado de segunda é cancelado na Zernio');
  assert.strictEqual(res.programacao_excluida, 3, 'segunda, terça e o sábado sem envio saem do calendário');
  assert.strictEqual(banco.zernio.length, 1, 'nada da programação excluída é agendado; só o cancelamento');
  assert.strictEqual(banco.zernio[0].corpo, undefined, 'a chamada é o DELETE');
  assert.ok(apagados.includes(BW('07')) && apagados.includes(BW('08')) && apagados.includes(BW('05')));
  assert.ok(!apagados.includes(BW('04')) && !apagados.includes(BW('03')), 'publicado e dia passado ficam');
  assert.strictEqual(banco.linhas.published[BW('04')].status, 'ok');
  assert.strictEqual(banco.linhas.published[BW('07')].status, 'error');
  assert.ok(banco.linhas.published[BW('07')].errorMsg.includes('excluída'));

  // Zernio fora do ar: o agendado fica (com aviso) e a execução seguinte tenta de novo
  const banco2 = criarBanco(estado, [{ status: 503, body: { error: 'fora do ar' } }]);
  const res2 = await S.gerarEAgendar({ env: ENV, f: banco2.f, agora: SEXTA, pausa: 0 });
  assert.strictEqual(res2.cancelados, 0);
  assert.ok(!Object.values(banco2.linhas.deleted).includes(BW('07')), 'sem cancelar, o card não é apagado');
  assert.ok(banco2.linhas.published[BW('07')].cancelErro.includes('fora do ar'));
  const res3 = await S.gerarEAgendar({ env: ENV, f: banco2.f, agora: SEXTA, pausa: 0 });
  assert.strictEqual(res3.cancelados, 1, 'a execução seguinte cancela');

  // Sem a programação lida do banco: nada é apagado nem agendado
  const semProg = Object.assign({}, estado);
  delete semProg.programacao;
  const banco3 = criarBanco(semProg);
  const res4 = await S.gerarEAgendar({ env: ENV, f: banco3.f, agora: SEXTA, pausa: 0 });
  assert.strictEqual(res4.programacao_excluida, 0);
  assert.strictEqual(banco3.zernio.length, 0, 'card sem programação conhecida não vai à Zernio');
}

// 23. Imagem temporária da Zernio que já venceu (a opção nunca foi para o Storage permanente): o servidor
//     troca pela imagem permanente de outra opção da mesma programação; sem alternativa, erro claro e nada
//     vai à Zernio (antes ela aceitava e só falhava na hora de postar: "Some media files failed to upload").
{
  const MORTA = 'https://media.zernio.com/temp/1795357128923_aa_Baldone_2.png';
  const PERM = 'https://ggphrgfgckpsspbsguhp.supabase.co/storage/v1/object/public/programacao/sorveteria/1_baldone1.jpg';
  const CARD = 'so_prog_dom_20261122';
  const dom = (variantes) => PROG(regra({ id: 'dom', nome: 'Domingo', empresa: 'sorveteria', dias: [0], hora: '10:00', formato: 'Story', variantes }));
  const comRede = (banco, vivas = []) => {
    const chamadas = [];
    const f = async (url, opts = {}) => {
      chamadas.push((opts.method || 'GET') + ' ' + url);
      const resp = (status, body, tipo) => ({ ok: status < 300, status, json: async () => body || {}, arrayBuffer: async () => new ArrayBuffer(4), headers: { get: () => tipo || null } });
      if (url.startsWith('https://media.zernio.com/temp/') && (opts.method || 'GET') === 'HEAD') return resp(vivas.includes(url) ? 200 : 404);
      if (url === PERM) return resp(200, {}, 'image/jpeg');
      if (url.endsWith('/media/presign')) return resp(200, { uploadUrl: 'https://up.exemplo/x', publicUrl: 'https://media.zernio.com/temp/copia.jpg' });
      if (url === 'https://up.exemplo/x') return resp(200);
      return banco.f(url, opts);
    };
    return { f, chamadas };
  };

  // Com alternativa permanente: troca a imagem e agenda
  const b1 = criarBanco(dom([
    { id: 'v2', titulo: 'Baldone 2', texto: '', imagem: MORTA, driveFileId: 'x' },
    { id: 'v1', titulo: 'Baldone 1', texto: '', imagem: PERM }
  ]));
  const r1 = comRede(b1);
  const res1 = await S.gerarEAgendar({ env: ENV, f: r1.f, agora: DOMINGO, pausa: 0 });
  assert.strictEqual(res1.imagem_trocada, 1);
  assert.strictEqual(res1.agendados, 1);
  assert.strictEqual(b1.linhas.images[CARD].zernioUrl, PERM, 'o card passa a usar a imagem que funciona');
  assert.strictEqual(b1.zernio[0].corpo.mediaItems[0].url, 'https://media.zernio.com/temp/copia.jpg');
  assert.strictEqual(b1.linhas.published[CARD].status, 'sent');

  // Imagem temporária ainda viva: segue como antes, sem troca
  const b2 = criarBanco(dom([{ id: 'v2', titulo: 'Baldone 2', texto: '', imagem: MORTA }]));
  const res2 = await S.gerarEAgendar({ env: ENV, f: comRede(b2, [MORTA]).f, agora: DOMINGO, pausa: 0 });
  assert.strictEqual(res2.imagem_trocada, undefined);
  assert.strictEqual(res2.agendados, 1);
  assert.strictEqual(b2.zernio[0].corpo.mediaItems[0].url, MORTA);

  // Sem alternativa: erro com o motivo, nada vai à Zernio
  const b3 = criarBanco(dom([{ id: 'v2', titulo: 'Baldone 2', texto: '', imagem: MORTA }]));
  const res3 = await S.gerarEAgendar({ env: ENV, f: comRede(b3).f, agora: DOMINGO, pausa: 0 });
  assert.strictEqual(res3.imagem_vencida, 1);
  assert.strictEqual(res3.agendados, 0);
  assert.strictEqual(b3.zernio.length, 0);
  assert.strictEqual(b3.linhas.published[CARD].status, 'error');
  assert.ok(/venceu na Zernio/.test(b3.linhas.published[CARD].errorMsg));
  // ...e a publicação manual (botão "Tentar de novo") também avisa com o motivo claro
  const man = await S.agendarNaZernio({ empresa: 'sorveteria', card: { date: '2026-11-23', time: '10h00', format: 'Story' }, imagem: MORTA, env: ENV, f: comRede(b3).f, agora: DOMINGO });
  assert.strictEqual(man.status, 'error');
  assert.ok(/venceu na Zernio/.test(man.errorMsg));
}

// Pausa: pausar só impedia criar post novo, e o que já estava agendado saía (a "Barca 2" de 30/12/2026).
{
  const card = (date) => ({ date, time: '09h00', format: 'Story', title: 'Barca', texto: '' });
  const AGENDADO = { status: 'sent', postId: 'p1', scheduledFor: '2026-11-23T12:00:00.000Z' };
  const montar = (r, pub, respostas, data = '2026-11-23') => criarBanco(Object.assign(PROG(regra(Object.assign({ gerados: { [data]: ID } }, r))), {
    edits: { [ID]: card(data) }, images: { [ID]: { status: 'ok', zernioUrl: VARIANTE.imagem } }, published: pub ? { [ID]: pub } : {}
  }), respostas);
  const rodar = (banco, agora = DOMINGO) => S.gerarEAgendar({ env: ENV, f: banco.f, agora, pausa: 0 });
  const chamadas = (banco) => banco.zernio.map((z) => z.metodo + ' ' + z.url.replace(ZERNIO, ''));

  // Já agendado: cancela na Zernio, mantém o card e não agenda de novo
  for (const pausa of [{ ativa: false }, { pausadaAte: '2026-12-07' }]) {
    const banco = montar(pausa, AGENDADO);
    const r = await rodar(banco);
    assert.deepStrictEqual(chamadas(banco), ['DELETE /p1'], JSON.stringify(pausa));
    assert.strictEqual(banco.linhas.published[ID].status, 'pausado');
    assert.ok(!banco.linhas.published[ID].postId && banco.linhas.edits[ID] && !(banco.linhas.deleted || []).includes(ID), 'o card fica');
    assert.strictEqual(r.pausados, 1);
    await rodar(banco);
    assert.strictEqual(banco.zernio.length, 1, 'segunda execução não faz nada');
  }
  // A Zernio não cancelou: continua agendado, com o motivo, e a próxima execução tenta de novo
  {
    const banco = montar({ ativa: false }, AGENDADO, [{ status: 500, body: { error: 'fora do ar' } }]);
    assert.strictEqual((await rodar(banco)).erros, 1);
    assert.strictEqual(banco.linhas.published[ID].status, 'sent');
    assert.ok(/fora do ar/.test(banco.linhas.published[ID].cancelErro));
    await rodar(banco);
    assert.strictEqual(banco.linhas.published[ID].status, 'pausado');
  }
  // Ainda sem agendamento: não agenda
  {
    const banco = montar({ ativa: false }, null);
    await rodar(banco);
    assert.deepStrictEqual(chamadas(banco), []);
  }
  // Data de volta: o post do dia da volta sai normalmente
  {
    const banco = montar({ pausadaAte: '2026-11-23' }, AGENDADO);
    await rodar(banco);
    assert.deepStrictEqual(chamadas(banco), []);
    assert.strictEqual(banco.linhas.published[ID].status, 'sent');
  }
  // Retomada antes da hora: o mesmo card volta a ser agendado
  {
    const banco = montar({}, { status: 'pausado', pausadoEm: '2026-11-20T00:00:00.000Z' });
    await rodar(banco);
    assert.deepStrictEqual(chamadas(banco), ['POST ']);
    assert.strictEqual(banco.linhas.published[ID].status, 'sent');
  }
  // Depois do último dia da programação: cancela o que estava agendado e não cria nem agenda mais nada
  {
    const banco = montar({ fim: '2026-11-22' }, AGENDADO);
    await rodar(banco);
    assert.deepStrictEqual(chamadas(banco), ['DELETE /p1'], 'depois do fim');
    assert.strictEqual(banco.linhas.published[ID].status, 'pausado');
    await rodar(banco);
    assert.strictEqual(banco.zernio.length, 1, 'não agenda de novo');
    assert.deepStrictEqual(Object.keys(banco.linhas.edits), [ID], 'nenhum card novo');
    // Término adiado: o mesmo card volta para a fila
    banco.linhas.programacao.regras[0].fim = '2026-11-30';
    await rodar(banco);
    assert.deepStrictEqual(chamadas(banco), ['DELETE /p1', 'POST ']);
  }
  {
    const banco = montar({ fim: '2026-11-22' }, AGENDADO, [{ status: 500, body: { error: 'fora do ar' } }]);
    await rodar(banco);
    assert.ok(/encerrada/.test(banco.linhas.published[ID].cancelErro), 'o motivo diz que encerrou');
  }
  // No último dia ainda sai
  {
    const banco = montar({ fim: '2026-11-23' }, null);
    await rodar(banco);
    assert.deepStrictEqual(chamadas(banco), ['POST ']);
  }
  // Atrasado, preso na Zernio com a conta desconectada: cancela. Já publicado: não mexe.
  const TERCA = Date.parse('2026-11-24T11:30:00Z');
  for (const [ig, esperado, status] of [['pending', ['GET /p1', 'DELETE /p1'], 'pausado'], ['published', ['GET /p1'], 'error']]) {
    const banco = montar({ ativa: false }, Object.assign({}, AGENDADO, { status: 'error', timedOut: true }),
      [{ status: 200, body: { post: { platforms: [{ platform: 'instagram', status: ig }] } } }, { status: 200, body: {} }]);
    await rodar(banco, TERCA);
    assert.deepStrictEqual(chamadas(banco), esperado, ig);
    assert.strictEqual(banco.linhas.published[ID].status, status);
  }
  // Recusado porque a conta caiu: o robô tenta de novo no dia seguinte, sem ninguém clicar
  {
    const banco = montar({}, { status: 'error', errorMsg: 'Zernio recusou: Account 1 (instagram "x") is disconnected and cannot be posted to.' });
    await rodar(banco);
    assert.strictEqual(banco.linhas.published[ID].status, 'sent');
  }
}

console.log('programacao-servidor: ok');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
