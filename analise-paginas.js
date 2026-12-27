// Análise por empresa — telas das abas internas: Visão geral, Público, Publicações, Melhores horários,
// Responder, Concorrentes, Relatórios, Inteligência e Configurações. Cada tela desenha dentro de #pz-pagina.
// "tok" compara com PZ.token: se o usuário já trocou de aba, a resposta antiga é descartada.

const fmtI = (v) => AnInsights.fmtInt(v);
const fmtD = (v, c) => AnInsights.fmtDec(v, c);

// Texto de apoio da tela e as ações dela (o título fica na linha do topo)
function pzCabecalho(texto, acoes = '') {
  return `<div class="pz-ph"><p>${pzEsc(texto)}</p><div class="pz-ph-acoes">${acoes}</div></div>`;
}

// Linha de tendência pequena, na cor da empresa
function pzSpark(serie) {
  const linha = AnInsights.caminhoLinha(serie, 240, 40, 2);
  return linha ? `<svg class="pz-spark" viewBox="0 0 240 40" preserveAspectRatio="none" aria-hidden="true"><path d="${linha} L240 40 L0 40 Z" fill="var(--c-graf)" fill-opacity=".08"/><path d="${linha}" fill="none" stroke="var(--c-graf)" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg>` : '';
}

// Indicador com variação contra o período anterior e linha de tendência.
function pzKpi(rotulo, valor, { delta = null, sufixo = '', serie = [], sub = '', s = 's3' } = {}) {
  const tom = delta == null ? '' : (delta > 0 ? 'alta' : (delta < 0 ? 'queda' : ''));
  const d = delta == null
    ? (sub ? `<span class="pz-delta">${sub}</span>` : '<span class="pz-delta">sem comparação</span>')
    : `<span class="pz-delta ${tom}" title="Contra o período anterior">${AnInsights.fmtSinal(delta)}%</span>`;
  return `<div class="pz-card kpi ${s}"><div class="pz-kpi">
    <span class="pz-kpi-lbl">${pzEsc(rotulo)}</span>
    <div class="pz-kpi-topo"><div class="pz-kpi-val">${valor}${sufixo ? `<small>${pzEsc(sufixo)}</small>` : ''}</div>${d}</div>
    ${pzSpark(serie)}
  </div></div>`;
}

// Barras horizontais. A barra cheia é o maior valor do grupo ou, quando informado, o valor "cheio" (100 nas porcentagens).
function pzRanking(itens, formatar = fmtI, sufixo = '', cheio = 0) {
  const max = cheio || Math.max(0, ...itens.map((i) => Number(i.valor) || 0)) || 1;
  return `<div class="pz-ranking">${itens.map((i) => {
    const pct = Math.max(0, Number(i.valor) || 0) / max * 100;
    return `<div class="pz-rank"><span class="pz-rank-rot">${pzEsc(i.rotulo)}</span><span class="pz-rank-val">${formatar(i.valor)}${sufixo}</span><div class="pz-rank-trilho"><div class="pz-rank-barra" style="width:${pct.toFixed(1)}%"></div></div></div>`;
  }).join('')}</div>`;
}

function pzPostCard(p, maxEng) {
  const tipo = p.tipoLabel || 'Publicação';
  const m = (rot, v) => `<div><b>${v == null ? 'n/d' : fmtI(v)}</b><span>${rot}</span></div>`;
  const barra = maxEng && p.engajamento != null
    ? `<div class="pz-rank-trilho" title="Engajamento desta publicação"><div class="pz-rank-barra" style="width:${(Math.max(0, p.engajamento) / maxEng * 100).toFixed(1)}%"></div></div>`
    : '';
  const link = /^https:\/\//.test(p.permalink || '') ? `<a class="pz-post-link" href="${pzEsc(p.permalink)}" target="_blank" rel="noopener noreferrer">Ver no Instagram</a>` : '';
  return `<article class="pz-post">
    <div class="pz-post-capa">${ic(p.tipo === 'reel' || p.tipo === 'video' ? 'video' : 'imagem')}${p.miniatura ? `<img src="${pzEsc(p.miniatura)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<span class="pz-pill">${pzEsc(tipo)}</span></div>
    <div class="pz-post-corpo">
      <div class="pz-post-data">${AnInsights.dataHora(p.publicadoEm)}</div>
      <div class="pz-post-txt">${pzEsc(p.legenda || 'Sem legenda')}</div>
      ${link}
      <div class="pz-post-m">${m('alcance', p.alcance)}${m('curtidas', p.curtidas)}${m('comentários', p.comentarios)}</div>
      ${barra}
    </div>
  </article>`;
}

// O que mudou no período, em frases geradas dos números sincronizados (nada é estimado).
function pzHtmlDestaques(lista) {
  const itens = lista.map((d) => `<li class="pz-destaque ${d.tom === 'alta' ? 'alta' : (d.tom === 'queda' ? 'queda' : '')}">${ic(d.tom === 'alta' ? 'sobe' : (d.tom === 'queda' ? 'desce' : 'grafico'))}
      <div><span>${pzEsc(d.titulo)}</span><b>${pzEsc(d.texto)}</b></div></li>`).join('');
  return `<section class="pz-card s12"><div class="pz-card-h"><div><h3>Resumo do período</h3></div></div><ul class="pz-destaques">${itens}</ul></section>`;
}

// Seletor de conta: as contas do Instagram de todas as empresas, agrupadas por empresa.
// Escolher uma conta de outra empresa abre essa empresa, na mesma seção.
function pzBarraConta(emp, dados, conta) {
  const contas = (dados.accounts || []).filter((c) => c.platform === 'instagram' && c.empresa);
  const minha = contas.some((c) => c.id === conta && c.empresa === emp.id);
  const grupos = PZ_EMPRESAS.map((e) => {
    const deEmpresa = contas.filter((c) => c.empresa === e.id);
    if (!deEmpresa.length) return '';
    const opcoes = deEmpresa.map((c) =>
      `<option value="${pzEsc(c.id)}" data-empresa="${e.id}"${c.id === conta && e.id === emp.id ? ' selected' : ''}>${pzEsc(pzNomeConta(c))}</option>`).join('');
    return `<optgroup label="${pzEsc(e.nome)}">${opcoes}</optgroup>`;
  }).join('');
  const seletor = contas.length
    ? `<select class="pz-campo" aria-label="Conta das análises" title="Conta das análises" onchange="pzEscolherConta(this)">${minha ? '' : `<option value="" selected disabled>${pzEsc(emp.nome)}: sem conta</option>`}${grupos}</select>`
    : '';
  return `<div class="pz-barra-conta">${seletor}</div>`;
}

// O mesmo seletor em todas as seções. Sem contas ou com erro na API, a tela aparece sem ele.
async function pzSeletorConta(emp, tok) {
  const contas = await pzContas();
  if (tok !== PZ.token || !contas.ok) return;
  const el = document.getElementById('pz-conta');
  if (el) el.innerHTML = pzBarraConta(emp, contas.dados, pzContaDaEmpresa(contas.dados, emp.id));
}

function pzEscolherConta(select) {
  const opcao = select.options[select.selectedIndex];
  const empresa = opcao.dataset.empresa;
  PZ.contaPor[empresa] = select.value;
  if (empresa === PZ.empresa) pzRender();
  else go(empresa); // a outra empresa abre na mesma seção
}

// ── Roteamento da empresa ────────────────────────────────────────────────────
async function pzPaginaEmpresa(el, id, sub, tok) {
  const emp = PZ_EMPRESAS.find((e) => e.id === id);
  el.innerHTML = '<div class="pz-skel" style="min-height:260px"></div>';
  const contas = await pzContas();
  if (tok !== PZ.token) return;
  if (!contas.ok) { el.innerHTML = pzAviso('erro', 'Não foi possível carregar as contas', contas.erro); return; }
  const dados = contas.dados;
  const conta = pzContaDaEmpresa(dados, id);
  if (conta) PZ.contaPor[id] = conta;
  const ig = pzIgDaEmpresa(dados, id);
  const precisaConta = ['visao', 'publico', 'publicacoes', 'horarios', 'relatorios', 'ia'].includes(sub);
  if (precisaConta && !ig.length) {
    el.innerHTML = pzVazio('imagem', `${emp.nome} ainda não tem conta do Instagram`,
      'Em Configurações, escolha a empresa da conta do Instagram. Depois disso, esta tela mostra os números dela.',
      '<button type="button" class="pz-btn primario" onclick="pzIr(\'contas\')">Ir para Configurações</button>');
    return;
  }
  if (sub === 'visao') return pzSecVisao(el, emp, dados, conta, tok);
  if (sub === 'publico') return pzSecPublico(el, emp, dados, conta, tok);
  if (sub === 'publicacoes') return pzSecPublicacoes(el, emp, dados, conta, tok);
  if (sub === 'responder') return pzSecResponder(el);
  if (sub === 'horarios') return pzSecHorarios(el, emp, dados, conta, tok);
  if (sub === 'concorrentes') return pzSecConcorrentes(el, emp, dados, tok);
  if (sub === 'relatorios') return pzSecRelatorios(el, emp, dados, conta, tok);
  if (sub === 'ia') return pzSecIA(el, emp, dados, conta, tok);
  return pzSecContas(el, emp, dados, tok);
}

// ── Visão geral ──────────────────────────────────────────────────────────────
async function pzSecVisao(el, emp, dados, conta, tok) {
  const [m, pubs] = await Promise.all([pzMetricas(conta), pzPublicacoes(conta, '', 'data')]);
  if (tok !== PZ.token) return;
  if (!m.ok) { el.innerHTML = pzAviso('erro', 'Não foi possível carregar as métricas', m.erro); return; }
  const d = m.dados;
  const lista = pubs.ok ? pubs.dados.publicacoes || [] : [];
  if (!(d.serie && d.serie.length)) {
    el.innerHTML = pzVazio('grafico', 'Sem métricas neste período',
      'Ainda não há dados sincronizados para esta conta no período. Escolha outro período ou sincronize em Configurações.',
      '<button type="button" class="pz-btn primario" onclick="pzIr(\'contas\')">Ir para Configurações</button>');
    return;
  }
  el.innerHTML = pzHtmlVisao(d, lista);
  pzDesenharGraficos('visao', d, lista);
}

function pzHtmlVisao(m, pubs) {
  const t = m.totais || {};
  const a = m.anteriores || {};
  const serie = m.serie || [];
  const por = (k) => serie.map((d) => d[k]);
  const horarios = m.melhoresHorarios || null;
  const destaques = AnInsights.destaques({ totais: t, anteriores: a, publicacoes: pubs, horarios, saldoSeguidores: m.saldoSeguidores, dias: m.dias || 0 });
  const opcoes = [['alcance', 'Alcance'], ['visualizacoes', 'Visualizações'], ['engajamento', 'Engajamento'], ['cliques', 'Cliques no link']];
  const seg = opcoes.map(([k, rot]) => `<button type="button" class="${PZ.metrica === k ? 'on' : ''}" aria-pressed="${PZ.metrica === k}" onclick="pzMetricaSet('${k}')">${rot}</button>`).join('');
  const itensTipo = Object.entries(AnInsights.resumoPorTipo(pubs)).filter(([, v]) => v.engajamentoMedio != null)
    .sort((x, y) => y[1].engajamentoMedio - x[1].engajamentoMedio)
    .map(([k, v]) => ({ rotulo: `${AnInsights.ROTULO_TIPO[k] || k} (${v.quantidade})`, valor: v.engajamentoMedio }));
  const cardTipos = itensTipo.length
    ? pzRanking(itensTipo, (v) => fmtD(v), ' interações')
    : pzVazio('imagem', 'Sem publicações medidas', 'A média por formato aparece quando as publicações do período forem sincronizadas.');
  const cardHorarios = horarios && horarios.suficiente
    ? pzRanking(horarios.top.map((x) => ({ rotulo: `${x.dia}, ${String(x.hora).padStart(2, '0')}h`, valor: x.media })), (v) => fmtD(v), ' interações')
    : pzVazio('relogio', 'Horários ainda sem base', `Precisa de pelo menos 10 publicações com medição. Hoje há ${horarios ? horarios.posts : 0}.`);
  const top = pubs.length
    ? `<section class="pz-card s12"><div class="pz-card-h"><div><h3>Publicações que mais engajaram</h3></div>
        <button type="button" class="pz-btn sm" onclick="pzSubir('publicacoes')">Ver todas</button></div>
        <div class="pz-posts">${AnInsights.topPublicacoes(pubs, 4).map((p) => pzPostCard(p, Math.max(...pubs.map((x) => x.engajamento || 0), 1))).join('')}</div></section>`
    : '';
  const saldo = m.saldoSeguidores == null ? 'saldo indisponível' : `${AnInsights.fmtSinal(m.saldoSeguidores, 0)} no período`;
  return `<div class="pz-grid">
    ${pzKpi('Alcance', fmtI(t.alcance), { delta: AnInsights.variacao(t.alcance, a.alcance), serie: por('alcance') })}
    ${pzKpi('Visualizações', fmtI(t.visualizacoes), { delta: AnInsights.variacao(t.visualizacoes, a.visualizacoes), serie: por('visualizacoes') })}
    ${pzKpi('Engajamento', fmtI(t.engajamento), { delta: AnInsights.variacao(t.engajamento, a.engajamento), serie: por('engajamento') })}
    ${pzKpi('Seguidores', m.seguidoresFim == null ? 'n/d' : fmtI(m.seguidoresFim), { sub: saldo, serie: por('seguidores') })}
    ${pzHtmlDestaques(destaques)}
    <section class="pz-card s8">
      <div class="pz-card-h"><div><h3>Evolução</h3><small>${AnInsights.diaCurto(m.ini)} a ${AnInsights.diaCurto(m.fim)}</small></div>
        <div class="pz-seg" role="group" aria-label="Métrica do gráfico">${seg}</div></div>
      <div class="pz-chart alto"><canvas id="pz-ch-evo" role="img" aria-label="Evolução da métrica escolhida no período"></canvas></div>
    </section>
    <section class="pz-card s4">
      <div class="pz-card-h"><div><h3>Seguidores</h3><small>Total da conta, dia a dia</small></div></div>
      <div class="pz-chart alto"><canvas id="pz-ch-seg" role="img" aria-label="Seguidores ao longo do período"></canvas></div>
    </section>
    <section class="pz-card s6"><div class="pz-card-h"><div><h3>Formatos que rendem</h3><small>Média de interações por publicação</small></div></div>${cardTipos}</section>
    <section class="pz-card s6"><div class="pz-card-h"><div><h3>Melhores horários</h3><small>Média de interações, horário de Brasília</small></div></div>${cardHorarios}</section>
    ${top}
  </div>`;
}

function pzMetricaSet(k) {
  PZ.metrica = k;
  pzRender();
}

// ── Público ──────────────────────────────────────────────────────────────────
async function pzSecPublico(el, emp, dados, conta, tok) {
  const m = await pzMetricas(conta);
  if (tok !== PZ.token) return;
  if (!m.ok) { el.innerHTML = pzAviso('erro', 'Não foi possível carregar', m.erro); return; }
  const p = m.dados.publico;
  if (!p) { el.innerHTML = pzVazio('pessoas', 'Público ainda não disponível', 'A Meta só informa quem são os seguidores quando a conta tem 100 seguidores ou mais.'); return; }
  const cartao = (titulo, itens) => `<section class="pz-card s6"><div class="pz-card-h"><div><h3>${titulo}</h3></div></div>
      ${itens && itens.length ? pzRanking(itens.map((x) => ({ rotulo: x.rotulo, valor: x.pct })), (v) => fmtD(v), '%', 100) : '<span class="muted">Sem dado</span>'}</section>`;
  el.innerHTML = pzCabecalho(`Porcentagem dos seguidores, atualizada em ${AnInsights.diaCurto(p.snapshot)}.`)
    + `<div class="pz-grid">${cartao('Faixa etária', p.idade)}${cartao('Gênero', p.genero)}${cartao('Cidades', p.cidades)}${cartao('Países', p.paises)}</div>`;
}

// Responder: a fila de comentários e de mensagens diretas das contas conectadas.
function pzSecResponder(el) {
  el.innerHTML = `<div class="pz-grid">${pzBoxRespostas()}${pzBoxDM()}</div>`;
}

// ── Publicações ──────────────────────────────────────────────────────────────
function pzBoxRespostas() {
  if (!pzPode('viewer')) return '';
  setTimeout(pzRespostasCarregar, 0);
  return `<section class="pz-card s6">
    <div class="pz-card-h"><div><h3>Comentários</h3><small>Dos posts mais recentes. Você revisa cada resposta antes de sair.</small></div>
      ${pzPode('editor') ? '<button type="button" class="pz-btn sm" onclick="pzRespostasSincronizar()">Buscar comentários</button>' : ''}</div>
    <div id="pz-resp-lista"><div class="pz-skel" style="min-height:60px"></div></div>
  </section>`;
}

// Um comentário ou mensagem com o rascunho da resposta (tipo: 'resp' ou 'dm')
function pzConversaHTML(l, tipo, envioLigado) {
  const id = pzEsc(l.id);
  const dm = tipo === 'dm';
  const acao = (dm ? 'pzDMAcao' : 'pzRespostaAcao');
  const prazo = dm ? `<p class="muted">Responda até ${pzEsc(AnInsights.dataHora(new Date(Date.parse(l.recebida_em) + 24 * 3600 * 1000).toISOString()))}</p>` : '';
  return `<div class="pz-conversa">
      <div class="pz-conversa-topo"><b>@${pzEsc((dm ? l.remetente_nome : l.comment_usuario) || 'alguém')}</b><span class="pz-pill">${pzEsc(l.categoria)}</span></div>
      <p>${pzEsc(dm ? l.mensagem_texto : l.comment_texto)}</p>${prazo}
      <textarea class="pz-campo" rows="2" aria-label="Resposta" id="pz-${tipo}-${id}">${pzEsc(l.rascunho || '')}</textarea>
      <div class="pz-chips" style="margin-top:8px">
        ${l.status === 'pendente' ? `<button type="button" class="pz-btn primario sm" onclick="${acao}('${id}','aprovar')">Aprovar</button>` : ''}
        ${envioLigado ? `<button type="button" class="pz-btn escuro sm" onclick="${acao}('${id}','enviar')">Enviar</button>` : ''}
        <button type="button" class="pz-btn sm" onclick="${acao}('${id}','editar')">Salvar texto</button>
        <button type="button" class="pz-btn sm" onclick="${acao}('${id}','descartar')">Descartar</button>
      </div>
      ${l.erro ? pzAviso('erro', 'Erro', l.erro) : ''}
    </div>`;
}

async function pzRespostasCarregar() {
  const alvo = document.getElementById('pz-resp-lista');
  if (!alvo) return;
  const r = await pzApi('respostas');
  if (!document.getElementById('pz-resp-lista')) return;
  if (!r.ok) { alvo.innerHTML = pzAviso('erro', 'Não foi possível carregar os comentários', r.erro); return; }
  alvo.innerHTML = pzHtmlRespostas(r.dados);
}

function pzHtmlRespostas(d) {
  const linhas = d.linhas || [];
  const aviso = d.envioLigado ? '' : pzAviso('info', 'O envio ainda está desligado', 'Dá para escrever e aprovar respostas. Elas só saem depois que a Meta liberar a permissão de comentários.');
  if (!linhas.length) return aviso + pzVazio('mensagem', 'Nenhum comentário para responder', 'Clique em Buscar comentários para ler os posts mais recentes.');
  return aviso + linhas.map((l) => pzConversaHTML(l, 'resp', d.envioLigado)).join('');
}

async function pzRespostasSincronizar() {
  const alvo = document.getElementById('pz-resp-lista');
  if (alvo) alvo.innerHTML = '<div class="pz-skel" style="min-height:60px"></div>';
  const r = await pzApi('respostas-sincronizar', { corpo: {} });
  if (!r.ok) pzToast(r.erro, true);
  else {
    const d = r.dados;
    const avisos = (d.avisos || []).length ? ` ${d.avisos.join(' ')}` : '';
    pzToast(`${d.novos} comentário(s) novo(s), ${d.rascunhos} rascunho(s).${avisos}`, Boolean((d.avisos || []).length));
  }
  pzRespostasCarregar();
}

async function pzRespostaAcao(id, acao) {
  const campo = document.getElementById('pz-resp-' + id);
  const texto = campo ? campo.value : undefined;
  const r = await pzApi('respostas-acao', { corpo: { id, acao, texto } });
  if (!r.ok) { pzToast(r.erro, true); return; }
  const mensagens = { editar: 'Texto salvo.', aprovar: 'Resposta aprovada.', descartar: 'Resposta descartada.', enviar: 'Resposta enviada.' };
  pzToast(mensagens[acao] || 'Pronto.');
  pzRespostasCarregar();
}

async function pzSecPublicacoes(el, emp, dados, conta, tok) {
  const res = await pzPublicacoes(conta, PZ.filtroPub.tipo, PZ.filtroPub.ordem);
  if (tok !== PZ.token) return;
  const tipos = [['', 'Todas'], ['post', 'Posts'], ['reel', 'Reels'], ['story', 'Stories'], ['carousel', 'Carrosséis'], ['video', 'Vídeos']];
  const ordens = [['data', 'Mais recentes'], ['alcance', 'Maior alcance'], ['visualizacoes', 'Mais visualizadas'], ['engajamento', 'Maior engajamento']];
  const chips = tipos.map(([v, t]) => `<button type="button" class="pz-chipbtn${PZ.filtroPub.tipo === v ? ' on' : ''}" aria-pressed="${PZ.filtroPub.tipo === v}" onclick="pzFiltroPub('tipo','${v}')">${t}</button>`).join('');
  const barra = `<div class="pz-ph"><div class="pz-chips">${chips}</div>
      <select class="pz-campo" aria-label="Ordenar por" onchange="pzFiltroPub('ordem', this.value)">${ordens.map(([v, t]) => `<option value="${v}"${PZ.filtroPub.ordem === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div>`;
  if (!res.ok) { el.innerHTML = barra + pzAviso('erro', 'Não foi possível carregar as publicações', res.erro); return; }
  const lista = res.dados.publicacoes || [];
  PZ.listaPub = lista;
  const concR = await pzConcorrentes();
  if (tok !== PZ.token) return;
  if (!lista.length) { el.innerHTML = barra + pzVazio('imagem', 'Nenhuma publicação com estes filtros', 'Troque o tipo ou sincronize as contas em Configurações.'); return; }
  const max = Math.max(...lista.map((p) => p.engajamento || 0), 1);
  el.innerHTML = barra + `<div class="pz-grid" style="margin-bottom:16px;align-items:start">${pzHtmlViral(lista, concR, emp)}${pzBoxAuditoria()}</div>
    <div class="pz-posts">${lista.slice(0, 60).map((p) => pzPostCard(p, max)).join('')}</div>
    ${lista.length > 60 ? '<p class="muted" style="margin-top:14px">Mostrando as 60 primeiras.</p>' : ''}`;
}

// ig-viral: o que se destacou contra a sua própria mediana, e a média de Reels contra os concorrentes.
function pzHtmlViral(lista, concR, emp) {
  const d = AnInsights.destaquesDaMediana(lista, 'visualizacoes');
  const seus = lista.filter((p) => p.tipo === 'reel' && p.visualizacoes != null).map((p) => p.visualizacoes);
  const mediaSeus = seus.length ? Math.round(seus.reduce((s, v) => s + v, 0) / seus.length) : null;
  const comDado = concR && concR.ok
    ? (concR.dados.concorrentes || []).filter((c) => c.empresa === emp.id && c.ultimo && c.ultimo.visualizacoesReelsMedia != null)
    : [];
  const mediaConc = comDado.length ? Math.round(comDado.reduce((s, c) => s + c.ultimo.visualizacoesReelsMedia, 0) / comDado.length) : null;
  const comparacao = `<div class="pz-num" style="margin-bottom:14px">
      <div><b>${mediaSeus == null ? 'n/d' : fmtI(mediaSeus)}</b><span>visualizações por Reel seu (${seus.length})</span></div>
      <div><b>${mediaConc == null ? 'n/d' : fmtI(mediaConc)}</b><span>por Reel dos concorrentes (${comDado.length})</span></div>
    </div>`;
  let corpo;
  if (!d.suficiente) corpo = pzAviso('info', 'Poucas publicações medidas', 'São necessárias pelo menos 4 publicações com visualizações para comparar.');
  else if (!d.itens.length) corpo = `<p class="muted">Nenhuma publicação passou de 1,5 vez a sua mediana de ${fmtI(d.mediana)} visualizações.</p>`;
  else corpo = `<ol class="pz-ia-lista">${d.itens.map((p) => `<li>${pzEsc(p.tipoLabel)} de ${AnInsights.dataHora(p.publicadoEm)}: <b>${fmtI(p.valor)}</b> visualizações, ${fmtD(p.vezesMediana)} vezes a mediana${p.formula ? `. Gancho: ${pzEsc(p.formula)}` : ''}${p.permalink ? `. <a href="${pzEsc(p.permalink)}" target="_blank" rel="noopener">Abrir</a>` : ''}</li>`).join('')}</ol>`;
  return `<section class="pz-card s7">
    <div class="pz-card-h"><div><h3>O que se destacou</h3><small>Acima de 1,5 vez a sua mediana de visualizações${d.suficiente ? ` (${fmtI(d.mediana)})` : ''}</small></div>
      <button type="button" class="pz-btn sm" title="Lista de todas as publicações medidas, com o tipo de gancho" onclick="pzSwipeFileCsv()">Baixar CSV</button></div>
    ${comparacao}${corpo}
  </section>`;
}

// ig-audit: post-mortem das publicações carregadas, com a IA (só lê os números sincronizados).
function pzBoxAuditoria() {
  if (!pzPode('editor')) return '';
  return `<section class="pz-card s5">
    <div class="pz-card-h"><div><h3>Análise com IA</h3><small>O que funcionou, o que parar e o que testar, só com os números destas publicações.</small></div></div>
    <button type="button" class="pz-btn primario" onclick="pzAuditoriaIA()">${ic('ia')}Analisar publicações</button>
    <div id="pz-aud-saida"></div>
  </section>`;
}

async function pzAuditoriaIA() {
  const saida = document.getElementById('pz-aud-saida');
  const lista = PZ.listaPub || [];
  if (lista.length < 4) { saida.innerHTML = pzAviso('info', 'Poucas publicações', 'Preciso de pelo menos 4 publicações com números para analisar.'); return; }
  const linhas = lista.slice(0, 30).map((p, i) => `#${i + 1} | ${p.tipoLabel} | ${p.publicadoEm ? AnInsights.dataHora(p.publicadoEm) : 'sem data'} | alcance ${p.alcance ?? 'n/d'} | visualizações ${p.visualizacoes ?? 'n/d'} | curtidas ${p.curtidas ?? 'n/d'} | comentários ${p.comentarios ?? 'n/d'} | legenda: ${String(p.legenda || '').slice(0, 120)}`);
  saida.innerHTML = '<div class="pz-skel" style="min-height:70px"></div>';
  const r = await pzApi('escrita', { corpo: { tipo: 'auditoria', pedido: `Publicações (mais recentes primeiro):\n${linhas.join('\n')}` } });
  if (!r.ok) { saida.innerHTML = pzAviso('erro', 'Não foi possível analisar', r.erro); return; }
  saida.innerHTML = `<div style="white-space:pre-line;margin-top:14px">${pzEsc(r.dados.texto)}</div>`
    + (r.dados.notas || []).map((n) => pzAviso('info', 'Atenção', n)).join('');
}

// ig-profile: auditoria do perfil com o que a API mostra. Itens que a API não mostra ficam fora da nota.
function pzBoxPerfil(contaId) {
  if (!contaId || !pzPode('viewer')) return '';
  return `<section class="pz-card s12">
    <div class="pz-card-h"><div><h3>Nota do perfil</h3><small>Avalia nome, bio, link, usuário e atividade. Destaques, posts fixados e capas não aparecem na API e ficam fora da nota.</small></div>
      <button type="button" class="pz-btn" onclick="pzPerfilAuditar('${pzEsc(contaId)}')">Avaliar perfil</button></div>
    <div id="pz-perfil-saida"></div>
  </section>`;
}

async function pzPerfilAuditar(contaId) {
  const saida = document.getElementById('pz-perfil-saida');
  saida.innerHTML = '<div class="pz-skel" style="min-height:90px"></div>';
  const r = await pzApi('perfil', { query: { conta: contaId } });
  if (!r.ok) { saida.innerHTML = pzAviso('erro', 'Não foi possível avaliar o perfil', r.erro); return; }
  const d = r.dados;
  PZ.perfilAtual = d;
  PZ.perfilConta = contaId;
  const itens = d.itens.map((i) => `<div class="pz-item"><div class="pz-item-txt"><b>${pzEsc(i.titulo)}</b>${i.dica ? `<small>${pzEsc(i.dica)}</small>` : ''}</div><span class="pz-pill ${i.status === 'ok' ? 'ok' : i.status === 'parcial' ? 'warn' : 'bad'}">${i.pontos} de ${i.max}</span></div>`).join('');
  saida.innerHTML = `<div class="pz-nota"><b>${d.nota}</b><span class="muted">de 100</span></div>
    <div class="pz-lista" style="margin:12px 0">${itens}</div>
    <p class="muted">Fora da nota: ${pzEsc(d.naoVerificados.map((i) => i.titulo).join(', '))}.</p>
    <div class="pz-form" style="margin-top:16px">
      <label class="pz-rotulo" style="flex:1 1 100%">Quer acrescentar algo à bio? (opcional)
        <textarea class="pz-campo" id="pz-perfil-oferta" rows="2" maxlength="600" placeholder="Ex.: aulas experimentais grátis esta semana"></textarea></label>
      <button type="button" class="pz-btn primario" onclick="pzPerfilBio()">${ic('ia')}Sugerir bio com IA</button>
    </div>
    <div id="pz-perfil-bio"></div>`;
}

async function pzPerfilBio() {
  const d = PZ.perfilAtual;
  const alvo = document.getElementById('pz-perfil-bio');
  if (!d || !alvo) return;
  const acrescimo = (document.getElementById('pz-perfil-oferta').value || '').trim();
  alvo.innerHTML = '<div class="pz-skel" style="min-height:60px"></div>';
  alvo.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  // Legendas reais das publicações sincronizadas: a IA descreve a página com o que ela já publica
  const pubs = await pzPublicacoes(PZ.perfilConta, '', 'data');
  const legendas = pubs.ok
    ? (pubs.dados.publicacoes || []).slice(0, 8).map((x) => String(x.legenda || '').trim().slice(0, 120)).filter((x) => x.length > 0)
    : [];
  const emp = pzEmpresaAtual();
  const pedido = [
    'Empresa: ' + emp.nome,
    'Nome atual do perfil: ' + (d.nome || '(sem nome)'),
    'Usuário: @' + (d.usuario || ''),
    'Bio atual: ' + (d.bio || '(vazia)'),
    'Link na bio: ' + (d.link ? 'sim' : 'não'),
    legendas.length ? 'Legendas recentes (dados reais):\n- ' + legendas.join('\n- ') : 'Legendas recentes: nenhuma sincronizada.',
    acrescimo ? 'O que a pessoa acrescentou: ' + acrescimo : ''
  ].filter(Boolean).join('\n');
  const r = await pzApi('escrita', { corpo: { tipo: 'bio', pedido } });
  if (!r.ok) { alvo.innerHTML = pzAviso('erro', 'Não foi possível sugerir a bio', r.erro); return; }
  const texto = r.dados.texto || '';
  alvo.innerHTML = '<div class="tbox" style="margin-top:14px;white-space:normal"><b>Sugestão de bio</b>'
    + '<div id="pz-bio-texto" style="white-space:pre-line;margin-top:6px">' + pzEsc(texto) + '</div>'
    + '<div class="muted" style="margin-top:6px">' + [...texto].length + ' caracteres. Confira e copie para o Instagram.</div>'
    + '<button type="button" class="pz-btn sm" style="margin-top:8px" onclick="pzCopiarBio()">Copiar</button>'
    + (r.dados.notas || []).map((n) => pzAviso('info', 'Confira', n)).join('')
    + '</div>';
  alvo.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function pzCopiarBio() {
  const el = document.getElementById('pz-bio-texto');
  if (el && navigator.clipboard) navigator.clipboard.writeText(el.textContent).then(() => pzToast('Bio copiada.'));
}

// Mensagens diretas (Fase 2): só quem escreveu nas últimas 24 horas. Enviar depende da liberação da Meta.
function pzBoxDM() {
  if (!pzPode('viewer')) return '';
  setTimeout(pzDMCarregar, 0);
  return `<section class="pz-card s6">
    <div class="pz-card-h"><div><h3>Mensagens diretas</h3><small>Só de quem escreveu nas últimas 24 horas.</small></div>
      ${pzPode('editor') ? '<button type="button" class="pz-btn sm" onclick="pzDMSincronizar()">Buscar mensagens</button>' : ''}</div>
    <div id="pz-dm-lista"><div class="pz-skel" style="min-height:60px"></div></div>
  </section>`;
}

async function pzDMCarregar() {
  const alvo = document.getElementById('pz-dm-lista');
  if (!alvo) return;
  const r = await pzApi('dm');
  if (!document.getElementById('pz-dm-lista')) return;
  if (!r.ok) { alvo.innerHTML = pzAviso('erro', 'Não foi possível carregar as mensagens', r.erro); return; }
  alvo.innerHTML = pzHtmlDM(r.dados);
}

function pzHtmlDM(d) {
  const linhas = d.linhas || [];
  const aviso = d.envioLigado ? '' : pzAviso('info', 'O envio ainda está desligado', 'Dá para escrever e aprovar respostas. Elas só saem depois que a Meta liberar a permissão de mensagens.');
  if (!linhas.length) return aviso + pzVazio('mensagem', 'Nenhuma mensagem para responder', 'Clique em Buscar mensagens para ler as das últimas 24 horas.');
  return aviso + linhas.map((l) => pzConversaHTML(l, 'dm', d.envioLigado)).join('');
}

async function pzDMSincronizar() {
  const alvo = document.getElementById('pz-dm-lista');
  if (alvo) alvo.innerHTML = '<div class="pz-skel" style="min-height:60px"></div>';
  const r = await pzApi('dm-sincronizar', { corpo: {} });
  if (!r.ok) pzToast(r.erro, true);
  else {
    const d = r.dados;
    const avisos = (d.avisos || []).length ? ` ${d.avisos.join(' ')}` : '';
    pzToast(`${d.novos} mensagem(ns) nova(s), ${d.rascunhos} rascunho(s).${avisos}`, Boolean((d.avisos || []).length));
  }
  pzDMCarregar();
}

async function pzDMAcao(id, acao) {
  const campo = document.getElementById('pz-dm-' + id);
  const texto = campo ? campo.value : undefined;
  const r = await pzApi('dm-acao', { corpo: { id, acao, texto } });
  if (!r.ok) { pzToast(r.erro, true); return; }
  const mensagens = { editar: 'Texto salvo.', aprovar: 'Resposta aprovada.', descartar: 'Resposta descartada.', enviar: 'Mensagem enviada.' };
  pzToast(mensagens[acao] || 'Pronto.');
  pzDMCarregar();
}

// ig-viral: swipe file. Todas as publicações medidas, com a fórmula e quantas vezes passaram da mediana.
function pzSwipeFileCsv() {
  const lista = PZ.listaPub || [];
  const d = AnInsights.destaquesDaMediana(lista, 'visualizacoes', 0, 100000);
  if (!d.suficiente || !d.itens.length) { pzToast('Não há publicações medidas para montar o swipe file.', true); return; }
  const cabecalho = ['data', 'tipo', 'formula', 'visualizacoes', 'vezes_a_mediana', 'alcance', 'curtidas', 'comentarios', 'legenda', 'link'];
  const campo = (v) => {
    const s = v == null ? '' : String(v);
    return /[";\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const linhas = d.itens.map((p) => [
    p.publicadoEm ? AnInsights.dataHora(p.publicadoEm) : '',
    p.tipoLabel || '',
    p.formula || '',
    p.valor,
    p.vezesMediana,
    p.alcance,
    p.curtidas,
    p.comentarios,
    String(p.legenda || '').split('\n')[0],
    p.permalink || ''
  ].map(campo).join(';'));
  const csv = '\uFEFF' + [cabecalho.join(';')].concat(linhas).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'swipe-file-' + pzEmpresaAtual().id + '.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function pzFiltroPub(campo, valor) {
  if (campo === 'tipo') PZ.filtroPub.tipo = valor;
  else PZ.filtroPub.ordem = valor;
  pzRender();
}

// ── Melhores horários ────────────────────────────────────────────────────────
async function pzSecHorarios(el, emp, dados, conta, tok) {
  const m = await pzMetricas(conta);
  if (tok !== PZ.token) return;
  if (!m.ok) { el.innerHTML = pzAviso('erro', 'Não foi possível carregar', m.erro); return; }
  const h = m.dados.melhoresHorarios;
  el.innerHTML = `<section class="pz-card"><div class="pz-card-h"><div><h3>Quando o público responde melhor</h3><small>Média de interações por horário de publicação (Brasília)</small></div></div>
      ${h && h.suficiente
        ? pzRanking(h.top.map((x) => ({ rotulo: `${x.dia}, ${String(x.hora).padStart(2, '0')}h (${x.posts} ${x.posts === 1 ? 'publicação' : 'publicações'})`, valor: x.media })), (v) => fmtD(v), ' interações')
          + '<p class="muted" style="margin-top:18px">Comece pelo primeiro horário e teste um fora do topo de vez em quando. Com poucas publicações, uma só já muda a ordem.</p>'
        : pzVazio('relogio', 'Ainda sem base para ranking', `Precisa de pelo menos 10 publicações com medição. Hoje há ${h ? h.posts : 0}.`)}
    </section>`;
}

// Gráficos da visão geral, depois que o HTML está no lugar.
function pzDesenharGraficos(sub, m) {
  if (sub !== 'visao') return;
  const serie = m.serie || [];
  const labels = serie.map((d) => AnInsights.diaCurto(d.data));
  const cor = pzEmpresaAtual().cor;
  const linha = (k, opcoes) => ({
    type: 'line',
    data: { labels, datasets: [{ data: serie.map((d) => d[k]), borderColor: cor, borderWidth: 2, tension: 0.3, pointRadius: 0, pointHoverRadius: 5, pointHoverBackgroundColor: cor, pointHoverBorderColor: '#fff', pointHoverBorderWidth: 2, fill: true, backgroundColor: cor + '14' }] },
    options: opcoes
  });
  pzGrafico('pz-ch-evo', linha(PZ.metrica, pzOpcoes()));
  pzGrafico('pz-ch-seg', linha('seguidores', pzOpcoes({ zero: false })));
}

// ── Concorrentes (de cada empresa) ───────────────────────────────────────────
function pzCardConcorrente(c) {
  const u = c.ultimo;
  const tipos = u && u.tipos ? Object.entries(u.tipos).filter(([, n]) => n > 0)
    .map(([k, n]) => `<span class="pz-pill">${pzEsc(AnInsights.ROTULO_TIPO[k] || k)}: ${n}</span>`).join('') : '';
  return `<article class="pz-card s4 pz-cartao">
    <div class="pz-cartao-topo"><span class="pz-empresa-ico" aria-hidden="true">${pzEsc((c.handle || '?').charAt(0).toUpperCase())}</span>
      <div style="flex:1"><h3>@${pzEsc(c.handle)}</h3>${c.displayName ? `<small>${pzEsc(c.displayName)}</small>` : ''}</div>
      ${pzPode('editor') ? `<button type="button" class="slide-remove" aria-label="Remover @${pzEsc(c.handle)}" title="Remover" onclick="pzConcRemover('${c.id}','${pzEsc(c.handle)}')">${ic('lixo')}</button>` : ''}</div>
    ${u ? `<div class="pz-num">
        <div><b>${fmtI(u.seguidores)}</b><span>seguidores</span></div>
        <div><b>${fmtI(u.publicacoes30d)}</b><span>posts em 30 dias</span></div>
        <div><b>${u.engajamentoMedio == null ? 'n/d' : fmtD(u.engajamentoMedio)}</b><span>engajamento médio</span></div>
        <div><b>${u.visualizacoesReelsMedia == null ? 'n/d' : fmtI(u.visualizacoesReelsMedia)}</b><span>visualizações por Reel</span></div>
      </div>
      ${pzSpark((c.historico || []).map((h) => h.seguidores))}
      ${tipos ? `<div class="pz-chips">${tipos}</div>` : ''}
      <small class="muted">Atualizado em ${AnInsights.dataHora(u.capturadoEm)}. ${fmtI(u.totalPublicacoes)} posts no total.</small>`
      : '<div><span class="pz-pill warn">Ainda sem consulta</span></div>'}
  </article>`;
}

// Comentário para outra conta: a Meta não deixa o app comentar em posts de terceiros.
// Você cola a legenda, o app gera o texto, e você copia e publica você mesmo.
function pzBoxComentario() {
  if (!pzPode('editor')) return '';
  return `<details class="opcional" style="margin-top:16px;background:var(--folha)"><summary>${ic('mensagem')}Escrever um comentário para o post de outra conta${ic('baixo')}</summary>
    <div style="align-items:stretch"><p class="muted">Cole a legenda do post, gere o comentário e publique você mesmo no Instagram: a Meta não deixa o painel comentar em posts de outras contas.</p>
      <textarea class="pz-campo" id="pz-com-legenda" aria-label="Legenda do post" rows="3" maxlength="2200" placeholder="Cole aqui a legenda do post"></textarea>
      <div><button type="button" class="pz-btn primario" onclick="pzGerarComentario()">${ic('ia')}Gerar comentário</button></div>
      <div id="pz-com-saida"></div></div>
  </details>`;
}

async function pzGerarComentario() {
  const legenda = (document.getElementById('pz-com-legenda').value || '').trim();
  const saida = document.getElementById('pz-com-saida');
  if (!legenda) { saida.innerHTML = pzAviso('info', 'Cole a legenda', 'Preciso do texto do post para escrever um comentário que faça sentido.'); return; }
  saida.innerHTML = '<div class="pz-skel" style="min-height:70px"></div>';
  const r = await pzApi('escrita', { corpo: { tipo: 'comentario', pedido: legenda } });
  if (!r.ok) { saida.innerHTML = pzAviso('erro', 'Não foi possível gerar o comentário', r.erro); return; }
  const avisos = (r.dados.avisos || []).map((a) => pzAviso('info', a.trecho, a.dica)).join('');
  saida.innerHTML = `<textarea class="pz-campo" id="pz-com-texto" aria-label="Comentário gerado" rows="3">${pzEsc(r.dados.texto)}</textarea>${avisos}
    <button type="button" class="pz-btn sm" style="margin-top:8px" onclick="pzCopiarComentario()">Copiar</button>`;
}

function pzCopiarComentario() {
  const campo = document.getElementById('pz-com-texto');
  if (!campo) return;
  campo.select();
  if (navigator.clipboard) navigator.clipboard.writeText(campo.value).then(() => pzToast('Comentário copiado.'));
}

async function pzSecConcorrentes(el, emp, dados, tok) {
  const r = await pzConcorrentes();
  if (tok !== PZ.token) return;
  if (!r.ok) { el.innerHTML = pzAviso('erro', 'Não foi possível carregar os concorrentes', r.erro); return; }
  const todos = r.dados.concorrentes || [];
  const meus = todos.filter((c) => c.empresa === emp.id);
  const semEmpresa = todos.filter((c) => !c.empresa);
  const acoes = pzPode('editor') ? `<button type="button" class="pz-btn" onclick="pzConcSincronizar()">${ic('atualizar')}Atualizar agora</button>` : '';
  const topo = pzCabecalho('Dados públicos de perfis profissionais, atualizados todo dia às 08h.', acoes);
  const form = pzPode('editor')
    ? `<section class="pz-card" style="margin-bottom:16px"><form class="pz-form" onsubmit="pzConcAdicionar(event, '${emp.id}')">
         <label class="pz-rotulo" style="flex:2 1 200px">Perfil do concorrente
           <input class="pz-campo" id="pz-conc-h" required maxlength="31" placeholder="@perfil" autocomplete="off"></label>
         <label class="pz-rotulo" style="flex:1 1 180px">Nome (opcional)
           <input class="pz-campo" id="pz-conc-n" maxlength="80" placeholder="Como você chama"></label>
         <button type="submit" class="pz-btn primario">Adicionar</button>
       </form><p class="muted" style="margin-top:10px">Só entra conta comercial ou de criador, e pública.</p></section>`
    : '';
  const aviso = r.dados.avisoConsulta ? pzAviso('info', 'Consulta indisponível', r.dados.avisoConsulta) : '';
  const extra = semEmpresa.length ? pzAviso('info', `${semEmpresa.length} ${semEmpresa.length > 1 ? 'concorrentes' : 'concorrente'} sem empresa`, 'Ligue cada um a uma empresa em Configurações, para aparecer aqui.') : '';
  el.innerHTML = topo + aviso + extra + form + (meus.length
    ? `<div class="pz-grid">${meus.map((c) => pzCardConcorrente(c)).join('')}</div>`
    : pzVazio('alvo', 'Nenhum concorrente cadastrado', 'Cadastre um perfil profissional para comparar frequência e engajamento.')) + pzBoxComentario();
}

async function pzConcAdicionar(ev, empresa) {
  ev.preventDefault();
  const handle = document.getElementById('pz-conc-h').value;
  const displayName = document.getElementById('pz-conc-n').value;
  pzToast('Consultando o perfil na Meta…');
  const r = await pzApi('concorrentes-adicionar', { corpo: { handle, displayName, empresa } });
  if (!r.ok) { pzToast(r.erro, true); return; }
  pzLimparCache();
  pzToast(`@${r.dados.concorrente.handle} cadastrado.`);
  pzRender();
}

async function pzConcRemover(id, handle) {
  if (!confirm(`Remover @${handle}? O histórico desse perfil também será apagado.`)) return;
  const r = await pzApi('concorrentes-remover', { corpo: { id } });
  if (!r.ok) { pzToast(r.erro, true); return; }
  pzLimparCache();
  pzToast(`@${handle} removido.`);
  pzRender();
}

async function pzConcSincronizar() {
  pzToast('Atualizando os concorrentes…');
  const r = await pzApi('concorrentes-sincronizar', { corpo: {} });
  if (!r.ok || !r.dados.ok) { pzToast(r.erro || r.dados.erro || 'Não foi possível atualizar.', true); return; }
  const falhas = (r.dados.resultados || []).filter((x) => !x.ok);
  pzLimparCache();
  pzToast(falhas.length ? falhas.map((x) => x.erro).join(' ') : 'Concorrentes atualizados.', falhas.length > 0);
  pzRender();
}

async function pzConcDefinirEmpresa(id, valor) {
  const r = await pzApi('concorrentes-empresa', { corpo: { id, empresa: valor || null } });
  if (!r.ok) { pzToast(r.erro, true); pzRender(); return; }
  pzLimparCache();
  pzToast('Empresa do concorrente salva.');
  pzRender();
}

// ── Relatórios (da conta da empresa) ─────────────────────────────────────────
async function pzSecRelatorios(el, emp, dados, conta, tok) {
  if (PZ.rel.empresa !== emp.id || PZ.rel.org !== PZ.org) {
    PZ.rel = { ...PZ.rel, empresa: emp.id, org: PZ.org, relatorio: null, csv: null, conta };
  }
  const ig = pzIgDaEmpresa(dados, emp.id);
  if (!ig.some((c) => c.id === PZ.rel.conta)) PZ.rel.conta = conta;
  if (tok !== PZ.token) return;
  const tipos = [['semanal', 'Últimos 7 dias'], ['mensal', 'Mês anterior'], ['personalizado', 'Outro período']];
  const datas = PZ.rel.tipo === 'personalizado'
    ? `<label class="pz-rotulo">Início<input class="pz-campo" type="date" id="pz-rel-ini" value="${PZ.rel.ini}"></label>
       <label class="pz-rotulo">Fim<input class="pz-campo" type="date" id="pz-rel-fim" value="${PZ.rel.fim}"></label>` : '';
  const escolha = ig.length > 1
    ? `<label class="pz-rotulo">Conta<select class="pz-campo" id="pz-rel-conta">${ig.map((c) => `<option value="${pzEsc(c.id)}"${c.id === PZ.rel.conta ? ' selected' : ''}>${pzEsc(pzNomeConta(c))}</option>`).join('')}</select></label>`
    : `<input type="hidden" id="pz-rel-conta" value="${pzEsc(PZ.rel.conta)}">`;
  const config = `<section class="pz-card" style="margin-bottom:16px"><div class="pz-form"${datas || ig.length > 1 ? '' : ' style="align-items:center"'}>
      <div class="pz-chips">${tipos.map(([v, t]) => `<button type="button" class="pz-chipbtn${PZ.rel.tipo === v ? ' on' : ''}" aria-pressed="${PZ.rel.tipo === v}" onclick="pzRelTipo('${v}')">${t}</button>`).join('')}</div>
      ${datas}${escolha}
      <button type="button" class="pz-btn primario" id="pz-rel-gerar" onclick="pzGerarRelatorio()">Gerar relatório</button>
    </div></section>`;
  const nome = pzNomeConta(ig.find((c) => c.id === PZ.rel.conta) || ig[0]);
  const saida = PZ.rel.relatorio
    ? `<div class="pz-ph"><p></p><div class="pz-ph-acoes"><button type="button" class="pz-btn" onclick="pzBaixarCsv()">${ic('baixar')}Baixar planilha</button><button type="button" class="pz-btn" onclick="window.print()">${ic('arquivo')}Salvar em PDF</button></div></div><div id="pz-folha" class="pz-folha">${pzHtmlRelatorio(PZ.rel.relatorio)}</div>`
    : pzVazio('arquivo', 'Escolha o período e gere o relatório', `Traz os números de ${nome}, a comparação com o período anterior e o que a API não mostra.`);
  el.innerHTML = config + saida;
}

function pzRelTipo(tipo) {
  PZ.rel.tipo = tipo;
  PZ.rel.relatorio = null;
  PZ.rel.csv = null;
  if (tipo === 'personalizado' && !PZ.rel.ini) {
    PZ.rel.fim = todayBR();
    PZ.rel.ini = AnaliseDemo.addDays(PZ.rel.fim, -29);
  }
  pzRender();
}

async function pzGerarRelatorio() {
  const conta = document.getElementById('pz-rel-conta').value;
  PZ.rel.conta = conta;
  const q = { tipo: PZ.rel.tipo, conta };
  if (PZ.rel.tipo === 'personalizado') {
    PZ.rel.ini = document.getElementById('pz-rel-ini').value;
    PZ.rel.fim = document.getElementById('pz-rel-fim').value;
    if (!PZ.rel.ini || !PZ.rel.fim) { pzToast('Escolha as duas datas.', true); return; }
    if (PZ.rel.ini > PZ.rel.fim) { pzToast('A data inicial é depois da final.', true); return; }
    q.ini = PZ.rel.ini;
    q.fim = PZ.rel.fim;
  }
  const botao = document.getElementById('pz-rel-gerar');
  if (botao) botao.disabled = true;
  const r = await pzApi('relatorio', { query: q });
  if (!r.ok) { pzToast(r.erro, true); if (botao) botao.disabled = false; return; }
  PZ.rel.relatorio = r.dados.relatorio;
  PZ.rel.csv = r.dados.csv;
  pzRender();
}

function pzBaixarCsv() {
  if (!PZ.rel.csv || !PZ.rel.relatorio) return;
  const blob = new Blob([PZ.rel.csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `relatorio-${PZ.rel.relatorio.tipo}-${PZ.rel.relatorio.periodo.ini}-${PZ.rel.relatorio.periodo.fim}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function pzHtmlRelatorio(r) {
  const n = (v) => (v == null ? 'n/d' : fmtI(v));
  const kpis = r.indicadores.map((i) => `<div><span>${pzEsc(i.rotulo)}</span><b>${n(i.valor)}</b><small>${i.variacao == null ? 'sem comparação' : AnInsights.fmtSinal(i.variacao) + '% vs anterior'}</small></div>`).join('')
    + `<div><span>Seguidores no fim</span><b>${n(r.seguidores.noFim)}</b><small>último valor sincronizado</small></div>`
    + `<div><span>Saldo de seguidores</span><b>${r.seguidores.saldo == null ? 'n/d' : AnInsights.fmtSinal(r.seguidores.saldo, 0)}</b><small>ganhos menos perdidos</small></div>`;
  const diario = r.diario.length
    ? `<h3>Dia a dia</h3><table><thead><tr><th>Data</th><th class="n">Alcance</th><th class="n">Visualizações</th><th class="n">Engajamento</th><th class="n">Cliques</th><th class="n">Seguidores</th></tr></thead><tbody>${r.diario.map((d) => `<tr><td>${AnInsights.diaCurto(d.data)}</td><td class="n">${n(d.alcance)}</td><td class="n">${n(d.visualizacoes)}</td><td class="n">${n(d.engajamento)}</td><td class="n">${n(d.cliques)}</td><td class="n">${n(d.seguidores)}</td></tr>`).join('')}</tbody></table>`
    : '';
  const pubs = r.publicacoes.length
    ? `<h3>Publicações no período (${r.publicacoes.length})</h3><table><thead><tr><th>Tipo</th><th>Data</th><th>Conta</th><th class="n">Alcance</th><th class="n">Curtidas</th><th class="n">Comentários</th><th class="n">Engajamento</th></tr></thead><tbody>${r.publicacoes.map((p) => `<tr><td>${pzEsc(p.tipo)}</td><td>${AnInsights.diaCurto(p.data)} ${String(p.hora).padStart(2, '0')}h</td><td>@${pzEsc(p.conta || '')}</td><td class="n">${n(p.alcance)}</td><td class="n">${n(p.curtidas)}</td><td class="n">${n(p.comentarios)}</td><td class="n">${n(p.engajamento)}</td></tr>`).join('')}</tbody></table>`
    : '';
  const lim = `<h3>Limitações e o que não aparece</h3><ul>${r.limitacoes.map((x) => `<li>${pzEsc(x)}</li>`).join('')}</ul>`;
  return `<h2>${pzEsc(r.titulo)}</h2>
    <div class="sub">Período ${AnInsights.diaCurto(r.periodo.ini)} a ${AnInsights.diaCurto(r.periodo.fim)} (${r.periodo.dias} dias), comparado com ${AnInsights.diaCurto(r.periodoAnterior.ini)} a ${AnInsights.diaCurto(r.periodoAnterior.fim)}</div>
    <div class="sub">Conta: ${pzEsc(r.escopo)}. Gerado em ${AnInsights.dataHora(r.geradoEm)}</div>
    ${r.semDados ? '<div class="sub" style="color:var(--erro);margin-top:8px">Sem dados sincronizados neste período. Os números aparecem como n/d.</div>' : ''}
    <h3>Indicadores</h3><div class="pz-kpis">${kpis}</div>
    ${diario}${pubs}${lim}`;
}

// ── Inteligência (análise com IA, da conta da empresa) ───────────────────────
async function pzSecIA(el, emp, dados, conta, tok) {
  const hist = await pzIAHist();
  if (tok !== PZ.token) return;
  const ig = pzIgDaEmpresa(dados, emp.id);
  const ids = ig.map((c) => c.id);
  if (!ids.includes(PZ.ia.conta)) PZ.ia.conta = conta;
  const analises = hist.ok ? (hist.dados.analises || []).filter((a) => a.contaId && ids.includes(a.contaId)) : [];
  const p = pzPeriodo();
  const escolha = ig.length > 1
    ? `<select class="pz-campo" aria-label="Conta" onchange="pzIaConta(this.value)">${ig.map((c) => `<option value="${pzEsc(c.id)}"${c.id === PZ.ia.conta ? ' selected' : ''}>${pzEsc(pzNomeConta(c))}</option>`).join('')}</select>` : '';
  const gerar = pzPode('editor')
    ? `<button type="button" class="pz-btn primario" onclick="pzGerarIA()" ${PZ.ia.gerando ? 'disabled' : ''}>${ic('ia')}${PZ.ia.gerando ? 'Analisando…' : `Analisar ${AnInsights.diaCurto(p.ini)} a ${AnInsights.diaCurto(p.fim)}`}</button>` : '';
  const mostrar = (PZ.ia.ver && analises.find((a) => a.id === PZ.ia.ver)) || analises[0] || null;
  const corpo = mostrar ? pzHtmlAnaliseIA(mostrar) : pzVazio('ia', 'Nenhuma análise ainda', 'Escolha o período no topo e gere a primeira análise.');
  const historico = analises.length > 1
    ? `<section class="pz-card s4"><div class="pz-card-h"><div><h3>Análises anteriores</h3></div></div>
       <div class="pz-chips">${analises.map((a) => `<button type="button" class="pz-chipbtn${mostrar && a.id === mostrar.id ? ' on' : ''}" title="Gerada em ${AnInsights.dataHora(a.criadaEm)}" onclick="pzVerIA('${a.id}')">${AnInsights.diaCurto(a.periodo.ini)} a ${AnInsights.diaCurto(a.periodo.fim)}${a.status === 'ok' ? '' : (a.status === 'insufficient_data' ? ', sem dados' : ', erro')}</button>`).join('')}</div></section>`
    : '';
  el.innerHTML = pzCabecalho('A IA lê só os números sincronizados: totais, médias por formato e horários. Não recebe legendas nem dados de seguidores.', escolha + gerar)
    + `<div class="pz-grid" style="align-items:start"><section class="pz-card ${historico ? 's8' : 's12'}">${corpo}</section>${historico}${pzBoxPerfil(conta)}</div>`;
}

function pzHtmlAnaliseIA(a) {
  const an = a.analise || {};
  const lista = (titulo, itens) => (itens && itens.length
    ? `<h4 class="pz-secao">${titulo}</h4><ul class="pz-ia-lista">${itens.map((x) => `<li>${pzEsc(x)}</li>`).join('')}</ul>`
    : '');
  const meta = `<small class="muted">${AnInsights.diaCurto(a.periodo.ini)} a ${AnInsights.diaCurto(a.periodo.fim)}, gerada em ${AnInsights.dataHora(a.criadaEm)}${a.modelo ? ` (${pzEsc(a.modelo)})` : ''}</small>`;
  if (a.status === 'insufficient_data' || a.status === 'error') {
    return `<h3>${a.status === 'error' ? 'A análise não foi gerada' : 'Dados insuficientes para analisar'}</h3>${meta}${lista('O que faltou', an.limitacoes)}`;
  }
  return `<h3>Resumo</h3>${meta}<p style="margin-top:10px;font-size:15px;line-height:1.6">${pzEsc(an.resumo || '')}</p>
    ${lista('Pontos fortes', an.pontos_fortes)}${lista('Pontos de atenção', an.pontos_de_atencao)}${lista('Próximos passos', an.proximos_passos)}${lista('Limitações', an.limitacoes)}`;
}

function pzIaConta(conta) { PZ.ia.conta = conta; }
function pzVerIA(id) { PZ.ia.ver = id; pzRender(); }

async function pzGerarIA() {
  const p = pzPeriodo();
  PZ.ia.gerando = true;
  pzRender();
  const r = await pzApi('ia-analisar', { corpo: { ini: p.ini, fim: p.fim, conta: PZ.ia.conta || undefined } });
  PZ.ia.gerando = false;
  if (!r.ok) { pzToast(r.erro, true); pzRender(); return; }
  pzLimparCache();
  PZ.ia.ver = r.dados.id || null;
  pzToast(r.dados.status === 'ok' ? 'Análise gerada.' : 'A análise não foi gerada. Veja o motivo.', r.dados.status !== 'ok');
  pzRender();
}

// Este aparelho: login do painel e do Google Drive, que valem só neste navegador.
function pzBoxAparelho() {
  const drive = typeof hasValidDriveToken === 'function' && hasValidDriveToken();
  const email = (PZ.sessao && PZ.sessao.user && PZ.sessao.user.email) || '';
  return `<section class="pz-card s12"><div class="pz-card-h"><div><h3>Este aparelho</h3></div></div><div class="pz-lista">
      <div class="pz-item"><div class="pz-item-txt"><b>Google Drive</b><small>${drive ? 'Conectado. As mídias ganham uma cópia na pasta da empresa.' : 'Não conectado. Conecte para buscar e guardar mídias.'}</small></div>
        ${drive ? '<span class="pz-pill ok">Conectado</span>' : '<button type="button" class="pz-btn sm" onclick="connectGoogleDrive()">Conectar</button>'}</div>
      <div class="pz-item"><div class="pz-item-txt"><b>Login do painel</b><small>${pzEsc(email)}</small></div><button type="button" class="pz-btn sm" onclick="pzSair()">Sair</button></div>
    </div></section>`;
}

// ── Contas (conexões e empresa de cada conta) ────────────────────────────────
async function pzSecContas(el, emp, dados, tok) {
  const todas = dados.accounts || [];
  const minhas = todas.filter((c) => c.empresa === emp.id);
  const semEmpresa = todas.filter((c) => !c.empresa);
  const conc = await pzConcorrentes();
  if (tok !== PZ.token) return;
  const concSemEmpresa = conc.ok ? (conc.dados.concorrentes || []).filter((c) => !c.empresa) : [];
  const podeAdm = pzPode('admin');
  const podeEdit = pzPode('editor');
  const opcoesEmp = (atual) => ['<option value="">Sem empresa</option>']
    .concat(PZ_EMPRESAS.map((e) => `<option value="${e.id}"${atual === e.id ? ' selected' : ''}>${pzEsc(e.nome)}</option>`)).join('');
  const rede = (c) => (c.platform === 'instagram' ? 'Instagram' : 'Facebook');
  const seletor = (c, atual) => (podeAdm
    ? `<select class="pz-campo" aria-label="Empresa de ${pzEsc(pzNomeConta(c))}" onchange="pzDefinirEmpresa('${pzEsc(c.id)}', this.value)">${opcoesEmp(atual)}</select>`
    : pzEsc((PZ_EMPRESAS.find((e) => e.id === atual) || { nome: 'Sem empresa' }).nome));
  const linha = (c) => `<tr>
      <td data-t="Conta"><b>${pzEsc(pzNomeConta(c))}</b></td><td data-t="Rede">${rede(c)}</td>
      <td data-t="Empresa">${seletor(c, c.empresa)}</td>
      <td data-t="Situação"><span class="pz-pill ${c.status === 'active' ? 'ok' : 'bad'}">${c.status === 'active' ? 'Ativa' : pzEsc(c.status)}</span></td>
      <td data-t="Sincronizada">${c.last_synced_at ? AnInsights.dataHora(c.last_synced_at) : 'nunca'}</td>
    </tr>`;
  const tabela = (cab, linhas) => `<table class="pz-tabela"><thead><tr>${cab.map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody>${linhas}</tbody></table>`;
  const tabelaMinhas = minhas.length
    ? tabela(['Conta', 'Rede', 'Empresa', 'Situação', 'Sincronizada'], minhas.map(linha).join(''))
    : pzVazio('ajustes', 'Nenhuma conta conectada', 'Conecte uma conta ou ligue uma das que estão sem empresa.');
  const cartao = (titulo, texto, corpo, acoes = '') => `<section class="pz-card s12"><div class="pz-card-h"><div><h3>${titulo}</h3>${texto ? `<small>${texto}</small>` : ''}</div>${acoes ? `<div class="pz-chips">${acoes}</div>` : ''}</div>${corpo}</section>`;
  const aSemEmpresa = semEmpresa.length
    ? cartao('Contas sem empresa', 'Ligue cada uma à empresa dela', tabela(['Conta', 'Rede', 'Ligar a'], semEmpresa.map((c) => `<tr>
          <td data-t="Conta"><b>${pzEsc(pzNomeConta(c))}</b></td><td data-t="Rede">${rede(c)}</td><td data-t="Ligar a">${seletor(c, null)}</td></tr>`).join('')))
    : '';
  const aConc = concSemEmpresa.length && podeEdit
    ? cartao('Concorrentes sem empresa', 'Ligue cada perfil a uma empresa para ele aparecer na Análise dela', tabela(['Perfil', 'Ligar a'], concSemEmpresa.map((c) => `<tr>
          <td data-t="Perfil"><b>@${pzEsc(c.handle)}</b></td>
          <td data-t="Ligar a"><select class="pz-campo" aria-label="Empresa de @${pzEsc(c.handle)}" onchange="pzConcDefinirEmpresa('${pzEsc(c.id)}', this.value)">${opcoesEmp(null)}</select></td></tr>`).join('')))
    : '';
  const acoes = podeAdm
    ? `<button type="button" class="pz-btn" onclick="pzSincronizar()">${ic('atualizar')}Sincronizar agora</button>
       <button type="button" class="pz-btn primario" onclick="pzConectar('meta-iniciar')">Conectar Instagram ou Facebook</button>`
    : '<span class="muted">Só owner ou admin conectam contas.</span>';
  el.innerHTML = `<div class="pz-grid">
      ${cartao('Contas conectadas', 'Sincronizam sozinhas todo dia, às 08h. A conexão usa o login oficial da Meta.', tabelaMinhas, acoes)}
      ${aSemEmpresa}${aConc}${pzBoxAparelho()}
    </div>`;
}

async function pzConectar(acao) {
  const r = await pzApi(acao, { corpo: {} });
  if (!r.ok || !r.dados.url) { pzToast(r.erro || 'Não foi possível iniciar a conexão.', true); return; }
  window.location.href = r.dados.url;
}

async function pzImportarPortfolio() {
  pzToast('Importando as contas do portfólio…');
  const r = await pzApi('importar-portfolio', { corpo: {} });
  if (!r.ok) { pzToast(r.erro, true); return; }
  pzLimparCache();
  pzToast(`${r.dados.importadas} conta(s) importada(s) de ${r.dados.contas} encontrada(s).`);
  pzRender();
}

async function pzSincronizar() {
  pzToast('Sincronizando as contas… pode levar até um minuto.');
  const r = await pzApi('sincronizar', { corpo: {} });
  if (!r.ok) { pzToast(r.erro, true); return; }
  if (r.dados.aviso) { pzToast(r.dados.aviso); return; }
  const resultados = r.dados.resultados || [];
  const falhas = resultados.filter((x) => !x.ok);
  pzLimparCache();
  pzToast(resultados.map((x) => (!x.ok ? `@${x.conta}: ${x.erro}` : `@${x.conta}: ${x.registros} registros`)).join(' · ') || 'Nada para sincronizar.', falhas.length > 0);
  pzRender();
}

async function pzDefinirEmpresa(contaId, valor) {
  const r = await pzApi('contas-empresa', { corpo: { contaId, empresa: valor || null } });
  if (!r.ok) { pzToast(r.erro, true); pzRender(); return; }
  pzLimparCache();
  pzToast('Empresa salva.');
  pzRender();
}
