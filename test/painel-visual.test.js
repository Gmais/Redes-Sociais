// Regras do visual do painel que já quebraram antes e não aparecem em teste de lógica:
// seção sem acesso pelo menu, janela transparente, situação do post errada, ícone inexistente e contraste baixo.
// Lê os arquivos reais. PAINEL_RAIZ aponta para outra cópia do painel, para conferir que o teste reprova a versão antiga.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const raiz = process.env.PAINEL_RAIZ || path.join(__dirname, '..');
const ler = (nome) => (fs.existsSync(path.join(raiz, nome)) ? fs.readFileSync(path.join(raiz, nome), 'utf8').replace(/\r\n/g, '\n') : '');
const html = ler('index.html'), css = ler('painel.css'), ui = ler('painel-ui.js'), app = ler('analise-app.js'), paginas = ler('analise-paginas.js');
const falhas = [];
const confere = (nome, fn) => { try { fn(); } catch (e) { falhas.push(`${nome}: ${e.message}`); } };
const trecho = (texto, inicio, fim) => {
  const i = texto.indexOf(inicio);
  assert.ok(i >= 0, 'não achei "' + inicio + '"');
  return texto.slice(i, texto.indexOf(fim, i) + fim.length);
};

confere('menu', () => {
  const c = {};
  vm.runInNewContext(trecho(app, 'const PZ_MENU', '\n];') + trecho(app, 'const PZ_SUBS', '\n];') + ';saida = { menu: PZ_MENU, subs: PZ_SUBS };', c);
  assert.strictEqual(c.saida.menu.map((m) => m[0]).join(), 'publicar,calendario,historico,analise,contas', 'Publicar vem primeiro e Histórico tem entrada própria');
  // Toda tela da análise do menu tem quem a desenhe
  c.saida.subs.forEach(([v]) => assert.ok(paginas.includes(`sub === '${v}'`), 'tela sem desenho: ' + v));
});

confere('janelas com fundo próprio', () => {
  const regra = /\.modal, \.modal-box, \.sx-box \{[^}]*background: var\(--folha\)/;
  assert.ok(regra.test(css), '.modal, .modal-box e .sx-box precisam de fundo');
  assert.ok(/--folha: #FFFFFF/i.test(css), '--folha é branco');
  assert.ok(html.includes('href="painel.css"') && !html.includes('analise.css'), 'a página usa a folha de estilo nova');
});

confere('situação de cada post', () => {
  const c = {
    pub: {}, feitos: {}, imagens: {}, pausados: {},
    regraPausadaDoCard: (i) => (c.pausados[i.id] ? {} : null),
    getPublishData: (id) => c.pub[id], done: (id) => !!c.feitos[id], hasValidImage: (id) => !!c.imagens[id],
    todayBR: () => '2026-12-27', isScheduledFuture: (p) => !!p && p.status === 'sent' && p.futuro === true
  };
  vm.createContext(c);
  vm.runInContext(trecho(html, 'const SITUACOES = {', '\n};') + trecho(html, 'function situacaoDoCard(item){', '\n}') + ';S = SITUACOES;', c);
  const caso = (esperado, date, { pub, feito, imagem, pausado } = {}) => {
    c.pausados.x = pausado; c.pub.x = pub; c.feitos.x = feito; c.imagens.x = imagem;
    assert.strictEqual(c.situacaoDoCard({ id: 'x', date }), esperado, esperado);
  };
  caso('semimagem', '2026-12-28');
  caso('agendar', '2026-12-28', { imagem: true });
  caso('agendado', '2026-12-28', { imagem: true, pub: { status: 'sent', futuro: true } });
  caso('publicado', '2026-12-20', { pub: { status: 'ok' } });
  caso('feito', '2026-12-20', { feito: true });
  caso('falhou', '2026-12-20', { pub: { status: 'error' } });
  caso('semconfirmar', '2026-12-20', { pub: { status: 'sent' } });
  caso('naosaiu', '2026-12-20', { imagem: true });
  // Programação pausada não aparece como falha nem como pendência; o que a pausa não conseguiu cancelar continua "Agendado"
  caso('pausado', '2026-12-28', { imagem: true, pausado: true });
  caso('pausado', '2026-12-28', { pausado: true, pub: { status: 'error' } });
  caso('agendado', '2026-12-28', { pausado: true, pub: { status: 'sent', futuro: true } });
  // O calendário pinta cada grupo por uma classe do CSS
  Object.values(c.S).forEach((s) => assert.ok(css.includes('.cal-' + s.grupo), 'sem cor no calendário: ' + s.grupo));
  // Marcado à mão não conta como publicado no Histórico
  const hist = trecho(html, 'function buildHist(){', '\n}');
  assert.ok(/conta\('publicado'\)/.test(hist) && /conta\('feito'\)/.test(hist), 'Histórico separa publicados de feitos');
});

// "Promoção de Dezembro" aparecia em 04/01: card depois do último dia da programação some das telas,
// menos o que já saiu, o marcado à mão e o que a Zernio ainda não cancelou.
confere('card depois do último dia da programação', () => {
  const c = {
    pub: {}, feitos: {}, PROG: { regras: [{ id: 'promo', fim: '2026-12-31' }, { id: 'livre' }] },
    Programacao: require(path.join(raiz, 'programacao.js')), getPublishData: (id) => c.pub[id], done: (id) => !!c.feitos[id]
  };
  vm.createContext(c);
  vm.runInContext(trecho(html, 'function cardEncerrado(item){', '\n}'), c);
  const some = (id, date) => c.cardEncerrado({ id, date });
  const JAN = 'ac_prog_promo_20270104';
  assert.strictEqual(some(JAN, '2027-01-04'), true);
  assert.strictEqual(some('ac_prog_promo_20261231', '2026-12-31'), false, 'o último dia aparece');
  assert.strictEqual(some('ac_prog_livre_20270104', '2027-01-04'), false, 'sem fim, aparece');
  assert.strictEqual(some('au_academia_20270104_1', '2027-01-04'), false, 'card comum aparece');
  for (const [status, esperado] of [['pausado', true], ['error', true], ['sent', false], ['ok', false]]) {
    c.pub[JAN] = { status };
    assert.strictEqual(some(JAN, '2027-01-04'), esperado, status);
  }
  c.pub = {}; c.feitos[JAN] = true;
  assert.strictEqual(some(JAN, '2027-01-04'), false, 'marcado como feito aparece');
  ['function renderPanel(profile){', 'function buildHist(){', 'function calEntries(){'].forEach((f) =>
    assert.ok(trecho(html, f, '\n}').includes('cardEncerrado('), f + ' mostra card encerrado'));
  assert.ok(html.includes('id="prog-fim"'), 'o formulário tem o último dia');
});

confere('ícones usados existem', () => {
  const c = {};
  vm.runInNewContext(trecho(ui, 'const ICONES = {', '\n};') + ';nomes = Object.keys(ICONES);', c);
  const usados = new Set();
  [html, app, paginas, ler('painel-login.js'), ler('programacao.js'), ler('conexoes.js')].forEach((t) => {
    for (const m of t.matchAll(/\bic\('([a-z]+)'\)|data-ic="([a-z]+)"|pzVazio\('([a-z]+)'|icone: '([a-z]+)'/g)) usados.add(m[1] || m[2] || m[3] || m[4]);
  });
  assert.ok(usados.size > 15, 'só ' + usados.size + ' ícones encontrados');
  usados.forEach((n) => assert.ok(c.nomes.includes(n), 'ícone inexistente: ' + n));
});

confere('contraste dos textos', () => {
  const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const razao = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const cor = (nome, bloco = css) => { const m = new RegExp('--' + nome + ': (#[0-9A-Fa-f]{6})').exec(bloco); assert.ok(m, 'cor --' + nome); return m[1]; };
  const min = (a, b, onde) => assert.ok(razao(a, b) >= 4.5, `${onde}: ${razao(a, b).toFixed(2)}`);
  ['tinta', 'tinta2', 'tinta3'].forEach((t) => ['folha', 'fundo'].forEach((f) => min(cor(t), cor(f), t + ' sobre ' + f)));
  ['ok', 'alerta', 'erro', 'info'].forEach((t) => min(cor(t), cor(t + '-f'), t));
  ['academia', 'sorveteria', 'gympulse'].forEach((e) => {
    const bloco = new RegExp(`body\\[data-tab="${e}"\\]\\s*\\{[^}]*\\}`).exec(css)[0];
    min(cor('c-txt', bloco), cor('c-f', bloco), e + ' texto');
    min(cor('c-sobre', bloco), cor('c', bloco), e + ' botão');
  });
});

if (falhas.length) {
  console.error('FALHOU (painel-visual)\n- ' + falhas.join('\n- '));
  process.exit(1);
}
console.log('ok (painel-visual)');
