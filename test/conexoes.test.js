// Aviso de conta desconectada e "Tentar de novo" no horário do card.
// Lê os arquivos reais. PAINEL_RAIZ aponta para outra cópia do painel, para conferir que o teste reprova a versão antiga.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const raiz = process.env.PAINEL_RAIZ || path.join(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const falhas = [];
const confere = (nome, fn) => { try { fn(); } catch (e) { falhas.push(`${nome}: ${e.message}`); } };
const trecho = (inicio, fim) => {
  const i = html.indexOf(inicio);
  assert.ok(i >= 0, 'não achei "' + inicio + '"');
  return html.slice(i, html.indexOf(fim, i) + fim.length);
};
const carregar = () => require(path.join(raiz, 'conexoes.js'));

// Resposta real de /api/zernio?acao=health em 30/12/2026 (sem os identificadores da Meta) e a recusa real de um post
const REAL = {
  academia: { ok: true, username: 'planetacorpoclubmais_', status: 'healthy', canPost: true, tokenValid: true, needsReconnect: false, issues: [] },
  sorveteria: { ok: false, username: 'sorvetesguriturvo_', status: 'error', canPost: true, tokenValid: false, needsReconnect: true, issues: ['Reconnect the account.'] },
  gympulse: { ok: false, username: 'gympulse.pro', status: 'error', canPost: true, tokenValid: false, needsReconnect: true, issues: ['Reconnect the account.'] }
};
const RECUSA = 'Zernio recusou a publicação: Account 6a3916335f7d1751ab4afbe3 (instagram "sorvetesguriturvo_") is disconnected and cannot be posted to. Your instagram access token is no longer valid. Please reconnect your account. After reconnecting, refresh your account IDs from GET /v1/accounts.';

confere('contas com problema', () => {
  const C = carregar();
  assert.deepStrictEqual(C.contasComProblema(REAL).map((c) => c.id + ':' + c.tipo), ['sorveteria:desconectada', 'gympulse:desconectada']);
  const ok = { ok: true };
  assert.deepStrictEqual(C.contasComProblema({ academia: ok, sorveteria: ok, gympulse: ok }), []);
  // A consulta falhou: não se sabe o estado da conta, então não há aviso
  assert.deepStrictEqual(C.contasComProblema({ sorveteria: { ok: false, error: 'Falha ao consultar a Zernio: status 503' } }), []);
  assert.deepStrictEqual(C.contasComProblema(undefined), []);
  assert.strictEqual(C.contasComProblema({ sorveteria: { ok: false, error: 'x', instagramAccountsNestaChave: [] } })[0].tipo, 'sumiu');
  assert.strictEqual(C.contasComProblema({ sorveteria: { ok: false, canPost: false, tokenValid: true } })[0].tipo, 'bloqueada');
});

confere('texto do aviso', () => {
  const C = carregar();
  const duas = C.textoDoAviso(C.contasComProblema(REAL));
  assert.ok(duas.includes('Sorveteria (@sorvetesguriturvo_) e GympulsePro (@gympulse.pro)'), duas);
  assert.ok(/nessas contas/.test(duas) && /sem remover a conta/.test(duas) && /outro login/.test(duas), duas);
  const uma = C.textoDoAviso(C.contasComProblema({ sorveteria: REAL.sorveteria }));
  assert.ok(/nessa conta/.test(uma) && !/outro login/.test(uma), uma);
  const mau = C.textoDoAviso([{ id: 'sorveteria', nome: 'Sorveteria', usuario: '<img src=x>', tipo: 'desconectada' }]);
  assert.ok(!mau.includes('<img'), 'nome de usuário entra escapado');
});

confere('erro de conta', () => {
  const C = carregar();
  assert.strictEqual(C.erroDeConta(RECUSA), true);
  assert.strictEqual(C.erroDeConta('Zernio recusou a publicação: Some media files failed to upload.'), false);
  assert.strictEqual(C.erroDeConta('Unexpected token \'R\', "Request En"... is not valid JSON'), false);
  assert.strictEqual(C.erroDeConta(null), false);
});

// O botão é clicado de verdade: roda o onclick que o painel desenhou, com as funções reais do index.html
confere('Tentar de novo', () => {
  const AGORA = Date.parse('2026-12-30T22:27:00Z'); // 19:27 em Brasília
  const montar = (card, pub) => {
    const chamadas = [];
    class Relogio extends Date { constructor(...a) { super(...(a.length ? a : [AGORA])); } static now() { return AGORA; } }
    const c = {
      Date: Relogio, chamadas, window: {}, module: undefined,
      findItem: () => ({ item: card, profile: 'sorveteria' }), getPublishData: () => pub, hasValidImage: () => true,
      ic: () => '', escHtmlRk: (t) => String(t), regraPausadaDoCard: () => null,
      publishToInstagram: (id, quando) => { chamadas.push(['publicar', quando || 'agora']); },
      retryPublish: () => { chamadas.push(['repetir']); }, openScheduleModal: () => { chamadas.push(['janela']); }
    };
    c.Conexoes = fs.existsSync(path.join(raiz, 'conexoes.js')) ? carregar() : {};
    vm.createContext(c);
    const seHouver = (inicio) => (html.includes(inicio) ? trecho(inicio, '\n}') : '');
    vm.runInContext(['function parseTimeStr(', 'function scheduledUtcMs(', 'function isScheduledFuture(', 'function brParts(', 'function fmtSched(',
      'function horarioParaTentar(', 'function tentarDeNovo(', 'function zernioErrorHint(', 'function publishBlockHTML('].map(seHouver).join('\n'), c);
    c.bloco = vm.runInContext(`publishBlockHTML('${card.id}')`, c);
    c.clicar = (rotulo) => {
      const b = [...c.bloco.matchAll(/onclick="([^"]+)">([^<]*)<\/button>/g)].find((m) => m[2] === rotulo);
      assert.ok(b, 'sem o botão ' + rotulo);
      vm.runInContext(b[1], c);
      return chamadas[chamadas.length - 1];
    };
    return c;
  };
  // O caso real: Story de 31/12 às 11:00, recusado em 30/12 às 19:24
  const real = montar({ id: 'so_new_1', date: '2026-12-31', time: '11:00' }, { status: 'error', errorMsg: RECUSA });
  assert.deepStrictEqual(real.clicar('Tentar de novo'), ['publicar', '2026-12-31T14:00:00.000Z'], 'mantém o horário do card');
  assert.ok(real.bloco.includes('31/12 às 11:00'), 'diz para quando vai: ' + real.bloco);
  assert.ok(!/is disconnected/.test(real.bloco) && /desconectada/.test(real.bloco), 'motivo em português');
  assert.deepStrictEqual(real.clicar('Mudar horário'), ['janela']);
  // Formato de hora dos cards da programação
  const prog = montar({ id: 'so_prog_1', date: '2027-01-05', time: '19h00' }, { status: 'error', errorMsg: RECUSA });
  assert.deepStrictEqual(prog.clicar('Tentar de novo'), ['publicar', '2027-01-05T22:00:00.000Z']);
  assert.ok(/Quando a conta voltar, ele é agendado sozinho para <b>05\/01 às 19:00/.test(prog.bloco), prog.bloco);
  // Horário que já passou: sai na hora, e o card avisa antes
  const passou = montar({ id: 'so_new_2', date: '2026-12-30', time: '10:00' }, { status: 'error', errorMsg: 'Erro de conexão' });
  assert.deepStrictEqual(passou.clicar('Tentar de novo'), ['publicar', 'agora']);
  assert.ok(/sai na hora/.test(passou.bloco), passou.bloco);
  assert.ok(passou.bloco.includes('Erro de conexão'), 'os outros erros continuam com a mensagem original');
  // Post que já existe na Zernio é repetido lá, nunca recriado (senão sairia duas vezes)
  const existe = montar({ id: 'so_prog_2', date: '2026-12-31', time: '10h00' }, { status: 'error', postId: 'p1', errorMsg: 'x' });
  assert.deepStrictEqual(existe.clicar('Tentar de novo'), ['repetir']);
  assert.ok(/sai na hora/.test(existe.bloco) && !existe.bloco.includes('Mudar horário'), existe.bloco);
});

confere('aviso na página', () => {
  assert.ok(/<main[^>]*>\s*<div [^>]*id="avisoContas"/.test(html), 'lugar do aviso no topo');
  assert.ok(html.indexOf('src="conexoes.js"') > 0 && html.indexOf('src="conexoes.js"') < html.indexOf('\n<script>\n'), 'conexoes.js carrega antes do script do painel');
});

if (falhas.length) {
  console.error('FALHOU (conexoes)\n- ' + falhas.join('\n- '));
  process.exit(1);
}
console.log('ok (conexoes)');
