// Programação de postagens que se repetem: feriados, datas e ordem das opções. Sem rede e sem navegador.
const assert = require('assert');
const P = require('../programacao.js');

// ── Páscoa e feriados móveis ─────────────────────────────────────────────────
assert.deepStrictEqual(P.pascoa(2026), { mes: 4, dia: 5 }, 'Páscoa de 2026 é 5 de abril');
assert.deepStrictEqual(P.pascoa(2025), { mes: 4, dia: 20 }, 'Páscoa de 2025 é 20 de abril');
assert.deepStrictEqual(P.pascoa(2024), { mes: 3, dia: 31 }, 'Páscoa de 2024 é 31 de março');

const f2026 = P.feriadosNacionais(2026);
assert.ok(f2026.some((f) => f.data === '2026-04-03' && f.nome === 'Sexta-feira Santa'), 'Sexta-feira Santa 2026');
assert.ok(f2026.some((f) => f.data === '2026-02-17'), 'Carnaval (terça) 2026 em 17 de fevereiro');
assert.ok(f2026.some((f) => f.data === '2026-06-04'), 'Corpus Christi 2026 em 4 de junho');
assert.ok(f2026.some((f) => f.data === '2026-11-02' && f.nome === 'Finados'), 'Finados é fixo');

assert.strictEqual(P.ehFeriado('2026-11-02', []), 'Finados');
assert.strictEqual(P.ehFeriado('2026-11-03', []), null, 'dia comum não é feriado');
assert.ok(P.ehFeriado('2026-11-03', ['2026-11-03']), 'dia extra informado pela pessoa conta como feriado');

// ── Datas ─────────────────────────────────────────────────────────────────────
assert.strictEqual(P.diaSemana('2026-11-23'), 1, '23 de novembro de 2026 é segunda-feira');
assert.strictEqual(P.diaSemana('2026-11-22'), 0, '22 de novembro de 2026 é domingo');
assert.deepStrictEqual(P.proximasDatas('2026-11-22', 3), ['2026-11-22', '2026-11-23', '2026-11-24']);
assert.strictEqual(P.deslocar('2026-12-31', 1), '2027-01-01', 'virada de ano');

// ── Ordem das opções: 1 = sempre a mesma; 2 = alterna; 3 = ciclo 1-2-3 ─────────
{
  const um = [{ id: 'a' }];
  const dois = [{ id: 'a' }, { id: 'b' }];
  const tres = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepStrictEqual([0, 1, 2, 3].map((i) => P.escolherPelaOrdem(um, i).id), ['a', 'a', 'a', 'a'], 'uma opção: sempre a mesma');
  assert.deepStrictEqual([0, 1, 2, 3].map((i) => P.escolherPelaOrdem(dois, i).id), ['a', 'b', 'a', 'b'], 'duas opções: alterna');
  assert.deepStrictEqual([0, 1, 2, 3, 4, 5, 6].map((i) => P.escolherPelaOrdem(tres, i).id), ['a', 'b', 'c', 'a', 'b', 'c', 'a'], 'três opções: ciclo');
  assert.strictEqual(P.escolherPelaOrdem([], 0), null, 'sem opções, nada');
}

// ── Planejamento de uma regra de segunda-feira ───────────────────────────────
const base = {
  id: 'promo', nome: 'Promoção', empresa: 'academia', dias: [1], hora: '09:00', formato: 'Post',
  pularFeriados: true, ativa: true, gerados: {}, proximo: 0
};
const tresOpcoes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

{
  // Janela de 22/11 a 12/12: segundas 23/11, 30/11 e 07/12
  const { regra: r1, novos } = P.planejarRegra(Object.assign({}, base, { variantes: tresOpcoes }), '2026-11-22', 21, []);
  assert.deepStrictEqual(novos.map((n) => n.data), ['2026-11-23', '2026-11-30', '2026-12-07'], 'uma postagem por segunda');
  assert.deepStrictEqual(novos.map((n) => n.variante.id), ['a', 'b', 'c'], 'semana a semana, na ordem das opções');
  assert.ok(novos.every((n) => n.cardId.startsWith('ac_prog_promo_')), 'ID do card traz o prefixo da empresa');
  assert.strictEqual(novos[0].cardId, 'ac_prog_promo_20261123');
  assert.strictEqual(r1.proximo, 3, 'o contador avança a cada postagem criada');

  // Gerar de novo não duplica
  const { novos: outra } = P.planejarRegra(r1, '2026-11-22', 21, []);
  assert.strictEqual(outra.length, 0, 'datas já geradas não se repetem');
}
{
  // Uma opção: a mesma em todas as semanas
  const { novos } = P.planejarRegra(Object.assign({}, base, { variantes: [{ id: 'unica' }] }), '2026-11-22', 21, []);
  assert.deepStrictEqual(novos.map((n) => n.variante.id), ['unica', 'unica', 'unica']);
}
{
  // Duas opções em quatro semanas: alterna
  const { novos } = P.planejarRegra(Object.assign({}, base, { variantes: [{ id: 'a' }, { id: 'b' }] }), '2026-11-22', 28, []);
  assert.deepStrictEqual(novos.map((n) => n.variante.id), ['a', 'b', 'a', 'b']);
}
{
  // Três opções em seis semanas: ciclo 1-2-3
  const { novos } = P.planejarRegra(Object.assign({}, base, { variantes: tresOpcoes }), '2026-11-22', 42, []);
  assert.deepStrictEqual(novos.map((n) => n.variante.id), ['a', 'b', 'c', 'a', 'b', 'c']);
}
{
  // A ordem continua de uma geração para a outra (uma semana por vez)
  let regra = Object.assign({}, base, { variantes: tresOpcoes });
  const ids = [];
  const datas = [['2026-11-22', 'semana 1'], ['2026-11-24', 'semana 2'], ['2026-11-30', 'semana 3'], ['2026-12-05', 'semana 4'], ['2026-12-12', 'semana 5']];
  for (const [hoje] of datas) {
    const { regra: nova, novos } = P.planejarRegra(regra, hoje, 7, []);
    regra = nova;
    novos.forEach((n) => ids.push(n.variante.id));
  }
  assert.deepStrictEqual(ids, ['a', 'b', 'c', 'a'], 'gerações separadas mantêm a sequência');
}
{
  // Feriado pulado: a semana fica sem post, e a sequência segue na semana seguinte
  const { novos } = P.planejarRegra(Object.assign({}, base, { variantes: tresOpcoes }), '2026-11-22', 42, ['2026-11-30']);
  assert.deepStrictEqual(novos.map((n) => n.data), ['2026-11-23', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28'], 'pula o dia marcado');
  assert.deepStrictEqual(novos.map((n) => n.variante.id), ['a', 'b', 'c', 'a', 'b'], 'a sequência não é quebrada pelo feriado');
}
{
  // Sem a opção de pular feriados, o dia entra
  const semPular = Object.assign({}, base, { variantes: tresOpcoes, pularFeriados: false });
  const { novos } = P.planejarRegra(semPular, '2026-11-22', 21, ['2026-11-30']);
  assert.strictEqual(novos.length, 3, 'com "pular feriados" desligado, o dia entra');
}
{
  // Regra desligada ou sem empresa válida não gera nada
  assert.strictEqual(P.planejarRegra(Object.assign({}, base, { variantes: tresOpcoes, ativa: false }), '2026-11-22', 21, []).novos.length, 0);
  assert.strictEqual(P.planejarRegra(Object.assign({}, base, { variantes: tresOpcoes, empresa: 'outra' }), '2026-11-22', 21, []).novos.length, 0);
}

// ── Horário de Brasília (agendamento na Zernio) ──
{
  assert.strictEqual(P.dataHoraMs('2026-11-23', '10h00'), Date.parse('2026-11-23T13:00:00Z'), '10h00 de Brasília é 13h UTC');
  assert.strictEqual(P.dataHoraMs('2026-11-23', '09:30'), Date.parse('2026-11-23T12:30:00Z'), 'aceita 09:30');
  assert.ok(Number.isNaN(P.dataHoraMs('2026-11-23', 'xx')), 'hora inválida não agenda');
}

// ── Data de início: a regra não gera datas antes dela ─────────────────────────
{
  const sem = P.planejarRegra(Object.assign({}, base, { variantes: tresOpcoes }), '2026-11-22', 21, []);
  assert.deepStrictEqual(sem.novos.map((n) => n.data), ['2026-11-23', '2026-11-30', '2026-12-07'], 'sem data de início, começa hoje');
  const com = P.planejarRegra(Object.assign({}, base, { variantes: tresOpcoes, inicio: '2026-11-30' }), '2026-11-22', 21, []);
  assert.deepStrictEqual(com.novos.map((n) => n.data), ['2026-11-30', '2026-12-07'], 'com início em 30/11, a 23/11 não entra');
}

// ── Opção fixada em um dia da semana ───────────────────────────────────────────
{
  // Opção 'm' fixada na segunda; 'u1' e 'u2' sem fixar, alternando nas quartas
  const r = Object.assign({}, base, {
    dias: [1, 3], variantes: [{ id: 'm', dia: 1 }, { id: 'u1', dia: null }, { id: 'u2' }]
  });
  const { novos } = P.planejarRegra(r, '2026-11-22', 21, []);
  assert.deepStrictEqual(novos.map((n) => n.variante.id), ['m', 'u1', 'm', 'u2', 'm', 'u1'],
    'segundas sempre com a fixada; quartas alternam entre as livres');
}
{
  // Duas opções fixadas no mesmo dia: alternam entre elas
  const { novos } = P.planejarRegra(Object.assign({}, base, { dias: [1], variantes: [{ id: 'a', dia: 1 }, { id: 'b', dia: 1 }] }), '2026-11-22', 28, []);
  assert.deepStrictEqual(novos.map((n) => n.variante.id), ['a', 'b', 'a', 'b']);
}
{
  // Opção fixada em um dia que não está marcado nos dias da semana nunca entra
  const { novos } = P.planejarRegra(Object.assign({}, base, { dias: [1], variantes: [{ id: 'x', dia: 5 }] }), '2026-11-22', 21, []);
  assert.strictEqual(novos.length, 0, 'opção fixada em dia não marcado não gera post');
}

{
  // Data marcada como gerada sem card no banco: recriada com a mesma opção, sem mexer no rodízio
  const { regra: r1 } = P.planejarRegra(Object.assign({}, base, { variantes: tresOpcoes }), '2026-11-22', 21, []);
  const perdido = r1.gerados['2026-11-30']; // era a opção 'b'
  const sem = P.planejarRegra(r1, '2026-11-22', 21, []);
  assert.strictEqual(sem.novos.length, 0, 'sem cardFalta, nada muda (navegador)');
  const { regra: r2, novos } = P.planejarRegra(r1, '2026-11-22', 21, [], { cardFalta: (id) => id === perdido });
  assert.deepStrictEqual(novos.map((n) => [n.data, n.variante.id, n.cardId, n.recriado]), [['2026-11-30', 'b', perdido, true]]);
  assert.strictEqual(r2.proximo, r1.proximo, 'recriar não avança o rodízio');
  const passado = P.planejarRegra(r1, '2026-12-01', 21, [], { cardFalta: (id) => id === perdido });
  assert.strictEqual(passado.novos.filter((n) => n.recriado).length, 0, 'data que já passou não é recriada');
}

{
  // Conteúdo repetido na Zernio
  const agora = Date.parse('2026-11-28T12:00:00Z');
  assert.ok(P.recusaRepetido({ status: 'error', errorMsg: 'Zernio recusou: This exact content is already scheduled, publishing, or was posted to this account within the last 24 hours.' }));
  assert.ok(P.recusaRepetido({ status: 'error', errorMsg: P.AVISO_REPETIDO }), 'o aviso do painel continua sendo recusa de repetido');
  assert.ok(!P.recusaRepetido({ status: 'error', errorMsg: 'media URL inválida' }), 'outro erro não é reenviado');
  assert.ok(!P.recusaRepetido({ status: 'sent' }));
  assert.ok(P.conteudoEmUso({ status: 'sent', scheduledFor: '2026-12-06T13:00:00.000Z' }, agora), 'agendado no futuro prende');
  assert.ok(P.conteudoEmUso({ status: 'ok', scheduledFor: '2026-11-28T09:00:00.000Z' }, agora), 'publicado há 3h prende');
  assert.ok(!P.conteudoEmUso({ status: 'ok', scheduledFor: '2026-11-22T13:00:00.000Z' }, agora), 'publicado há 6 dias libera');
  assert.ok(!P.conteudoEmUso({ status: 'error' }, agora));
  assert.ok(!P.conteudoEmUso({ status: 'ok' }, agora), 'sem data não prende');
  assert.strictEqual(P.assinaturaConteudo('u', ' a '), P.assinaturaConteudo('u', 'a'));
  assert.notStrictEqual(P.assinaturaConteudo('u1', ''), P.assinaturaConteudo('u2', ''));
}

{
  // Opção sem imagem fica fora do rodízio quando há opção com imagem (30/11: "Milk 2" e "Segunda 1" sem imagem não saíram)
  const regra = { id: 'r', nome: 'Promo', empresa: 'sorveteria', ativa: true, dias: [1], hora: '10:00', formato: 'Story', gerados: {}, proximo: 0,
    variantes: [{ id: 'a', imagem: 'https://x/a.png' }, { id: 'b', imagem: '' }, { id: 'c', imagem: 'https://x/c.png' }] };
  const { novos } = P.planejarRegra(regra, '2026-11-22', 21, []);
  assert.deepStrictEqual(novos.map((n) => n.variante.id), ['a', 'c', 'a']);
  const soSem = Object.assign({}, regra, { variantes: [{ id: 'x', imagem: '' }] });
  assert.strictEqual(P.planejarRegra(soSem, '2026-11-22', 7, []).novos.length, 1, 'nenhuma com imagem: card é criado mesmo assim (com aviso no painel)');
  assert.ok(P.tentarDeNovo({ status: 'error', reagendar: true, errorMsg: 'Imagem trocada' }));
  assert.ok(P.tentarDeNovo({ status: 'error', errorMsg: P.AVISO_REPETIDO }));
  assert.ok(!P.tentarDeNovo({ status: 'error', errorMsg: 'Image not found' }));
  assert.ok(!P.tentarDeNovo({ status: 'sent', reagendar: true }));
}

{
  // Programação dona do card, e se o post ainda não saiu (apagar os futuros de uma programação excluída)
  assert.strictEqual(P.regraDoCard('so_prog_rmws157sl9b0u_20261207'), 'rmws157sl9b0u');
  assert.strictEqual(P.regraDoCard('ac_0912_1'), null, 'card comum não é de programação');
  assert.strictEqual(P.regraDoCard(undefined), null);
  const agora = Date.parse('2026-12-04T14:00:00Z'); // sexta, 11h em Brasília
  const card = (date, time) => ({ date, time });
  assert.ok(P.cardAindaNaoSaiu(card('2026-12-07', '10h00'), { status: 'sent', scheduledFor: '2026-12-07T13:00:00.000Z' }, agora), 'agendado para segunda');
  assert.ok(!P.cardAindaNaoSaiu(card('2026-12-04', '10h00'), { status: 'ok', scheduledFor: '2026-12-04T13:00:00.000Z' }, agora), 'publicado hoje cedo fica no histórico');
  assert.ok(!P.cardAindaNaoSaiu(card('2026-12-04', '10h00'), { status: 'sent', scheduledFor: '2026-12-04T13:00:00.000Z' }, agora), 'horário já passou: está saindo');
  assert.ok(!P.cardAindaNaoSaiu(card('2026-12-08', '10h00'), { status: 'publishing' }, agora), 'enviando agora não é mexido');
  assert.ok(P.cardAindaNaoSaiu(card('2026-12-08', '10h00'), undefined, agora), 'sem envio, dia futuro');
  assert.ok(P.cardAindaNaoSaiu(card('2026-12-08', '10h00'), { status: 'error', errorMsg: 'x' }, agora), 'com erro, dia futuro');
  assert.ok(!P.cardAindaNaoSaiu(card('2026-12-01', '10h00'), undefined, agora), 'dia que já passou fica');
}

// Pausa com data de volta: não cria nada até a véspera, e cria a partir do dia da volta sem ninguém religar
{
  const P = require('../programacao.js');
  const base = { id: 'x', nome: 'Promo', empresa: 'sorveteria', dias: [1, 2, 3], hora: '10:00', ativa: true, gerados: {}, proximo: 0, variantes: [{ id: 'a', imagem: 'u' }] };
  const datas = (extra) => P.planejarRegra(Object.assign({}, base, extra), '2027-02-01', 7, []).novos.map((n) => n.data);
  assert.deepStrictEqual(datas({}), ['2027-02-01', '2027-02-02', '2027-02-03']);
  assert.deepStrictEqual(datas({ pausadaAte: '2027-02-03' }), ['2027-02-03']);
  assert.deepStrictEqual(datas({ pausadaAte: '2027-03-01' }), []);
  assert.deepStrictEqual(datas({ pausadaAte: '2027-01-15' }), ['2027-02-01', '2027-02-02', '2027-02-03'], 'volta que já passou não pausa');
  assert.strictEqual(P.pausadaEm({ ativa: false }, '2030-01-01'), true);
  assert.strictEqual(P.pausadaEm({ ativa: true, pausadaAte: '2027-02-03' }, '2027-02-03'), false, 'no dia da volta já sai');
  // Programações antigas não têm o campo "ativa": valem como ativas, como na lista do painel
  assert.strictEqual(P.pausadaEm({}, '2027-02-03'), false);
}

// Último dia ("fim"): a "Promoção de Dezembro Segunda" criou e agendou post para 04/01/2027
{
  const P = require('../programacao.js');
  const base = { id: 'x', nome: 'Promoção de Dezembro', empresa: 'academia', dias: [1, 4], hora: '09:00', ativa: true, gerados: {}, proximo: 0, variantes: [{ id: 'a', imagem: 'u' }] };
  const datas = (extra) => P.planejarRegra(Object.assign({}, base, extra), '2026-12-28', 14, []).novos.map((n) => n.data);
  assert.deepStrictEqual(datas({}), ['2026-12-28', '2026-12-31', '2027-01-04', '2027-01-07'], 'sem fim, repete para sempre');
  assert.deepStrictEqual(datas({ fim: '' }).length, 4, 'campo vazio é sem fim');
  assert.deepStrictEqual(datas({ fim: '2026-12-31' }), ['2026-12-28', '2026-12-31'], 'o último dia ainda sai');
  assert.deepStrictEqual(datas({ fim: '2026-12-31', pausadaAte: '2026-12-30' }), ['2026-12-31'], 'pausa e fim juntos');
  // O que já estava agendado depois do fim é segurado; o do último dia, não
  const agora = Date.parse('2026-12-31T11:00:00Z');
  const pub = (d) => ({ status: 'sent', postId: 'p', scheduledFor: d + 'T18:00:00.000Z' });
  const regra = Object.assign({}, base, { fim: '2026-12-31' });
  assert.strictEqual(P.precisaSegurar(regra, { date: '2027-01-04' }, pub('2027-01-04'), agora), 'agendado');
  assert.strictEqual(P.precisaSegurar(regra, { date: '2026-12-31' }, pub('2026-12-31'), agora), '');
  assert.strictEqual(P.pausadaEm(regra, '2027-01-04'), false, 'encerrada não é pausada: "Retomar" não vale para ela');
}

console.log('programacao: ok');
