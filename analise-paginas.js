// Análise por empresa — telas das abas internas: Visão geral, Público, Publicações, Melhores horários,
// Concorrentes, Relatórios, Inteligência e Contas. Cada tela desenha dentro de #pz-pagina.
// "tok" compara com PZ.token: se o usuário já trocou de aba, a resposta antiga é descartada.

let pzSeq = 0;
const pzUid = () => 'pz' + (++pzSeq);
const fmtI = (v) => AnInsights.fmtInt(v);
const fmtD = (v, c) => AnInsights.fmtDec(v, c);

function pzCabecalho(titulo, texto, acoes = '') {
  return `<div class="pz-ph"><div><h1>${pzEsc(titulo)}</h1>${texto ? `<p>${pzEsc(texto)}</p>` : ''}</div><div class="pz-ph-acoes">${acoes}</div></div>`;
}

// Indicador com variação contra o período anterior e linha de tendência.
function pzKpi(rotulo, valor, { delta = null, sufixo = '', serie = [], cor = '#6D4AFF', sub = '', s = 's3' } = {}) {
  const tom = delta == null ? '' : (delta > 0 ? 'alta' : (delta < 0 ? 'queda' : ''));
  const seta = delta == null ? '' : (delta > 0 ? '▲ ' : (delta < 0 ? '▼ ' : ''));
  const d = delta == null ? '<span class="pz-delta">sem comparação</span>' : `<span class="pz-delta ${tom}">${seta}${AnInsights.fmtSinal(delta)}%</span>`;
  const linha = AnInsights.caminhoLinha(serie, 240, 44, 2);
  const id = pzUid();
  const spark = linha
    ? `<svg class="pz-spark" viewBox="0 0 240 44" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${cor}" stop-opacity=".22"/><stop offset="1" stop-color="${cor}" stop-opacity="0"/></linearGradient></defs><path d="${linha} L240 44 L0 44 Z" fill="url(#${id})"/><path d="${linha}" fill="none" stroke="${cor}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></svg>`
    : '';
  return `<div class="pz-card ${s}"><div class="pz-kpi">
    <div class="pz-kpi-topo"><span class="pz-kpi-lbl">${pzEsc(rotulo)}</span>${d}</div>
    <div class="pz-kpi-val">${valor}${sufixo ? `<small>${pzEsc(sufixo)}</small>` : ''}</div>
    ${sub ? `<div class="muted" style="font-size:12px">${sub}</div>` : ''}
    ${spark}
  </div></div>`;
}

// Barras horizontais, com a maior do grupo como referência.
function pzRanking(itens, formatar = fmtI, sufixo = '') {
  const max = Math.max(0, ...itens.map((i) => Number(i.valor) || 0)) || 1;
  return `<div class="pz-ranking">${itens.map((i) => {
    const pct = Math.max(0, Number(i.valor) || 0) / max * 100;
    return `<div class="pz-rank"><span class="pz-rank-rot">${pzEsc(i.rotulo)}</span><span class="pz-rank-val">${formatar(i.valor)}${sufixo}</span><div class="pz-rank-trilho"><div class="pz-rank-barra" style="width:${pct.toFixed(1)}%"></div></div></div>`;
  }).join('')}</div>`;
}

function pzPostCard(p, maxEng) {
  const tipo = p.tipoLabel || 'Publicação';
  const capa = p.miniatura
    ? `<img src="${pzEsc(p.miniatura)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`
    : `<span class="pz-tipo-capa">${pzEsc(tipo)}</span>`;
  const m = (rot, v) => `<div><b>${v == null ? 'n/d' : fmtI(v)}</b><span>${rot}</span></div>`;
  const barra = maxEng && p.engajamento != null
    ? `<div class="pz-rank-trilho" title="Engajamento desta publicação"><div class="pz-rank-barra" style="width:${(Math.max(0, p.engajamento) / maxEng * 100).toFixed(1)}%"></div></div>`
    : '';
  const link = /^https:\/\//.test(p.permalink || '') ? `<a class="pz-post-link" href="${pzEsc(p.permalink)}" target="_blank" rel="noopener noreferrer">Ver no Instagram ↗</a>` : '';
  return `<article class="pz-post">
    <div class="pz-post-capa">${capa}<span class="pz-pill roxo">${pzEsc(tipo)}</span></div>
    <div class="pz-post-corpo">
      <div class="pz-post-data">@${pzEsc(p.conta || '')} · ${AnInsights.dataHora(p.publicadoEm)}</div>
      <div class="pz-post-txt">${pzEsc(p.legenda || 'Sem legenda')}</div>
      ${barra}
      <div class="pz-post-m">${m('alcance', p.alcance)}${m('curtidas', p.curtidas)}${m('comentários', p.comentarios)}</div>
      ${link}
    </div>
  </article>`;
}

// Painel escuro com os destaques, gerados dos números.
function pzHtmlDestaques(lista, titulo = 'Destaques do período', texto = 'Frases geradas dos números sincronizados. Nada é estimado.') {
  const itens = lista.map((d) => `<div class="pz-destaque ${d.tom === 'alta' ? 'alta' : (d.tom === 'queda' ? 'queda' : '')}">
      <span class="pz-tom"><i></i>${pzEsc(d.titulo)}</span>
      <b>${pzEsc(d.texto)}</b>
    </div>`).join('');
  return `<div class="pz-card pz-hero s12">
      <div class="pz-card-h"><div><h3>${pzEsc(titulo)}</h3><small>${pzEsc(texto)}</small></div></div>
      <div class="pz-destaques">${itens}</div>
    </div>`;
}

// Seletor de conta: lista as contas do Instagram de todas as empresas, agrupadas por empresa.
// Escolher uma conta de outra empresa abre essa empresa (o menu do topo fica oculto nessas abas).
function pzBarraConta(emp, dados, conta) {
  const contas = (dados.accounts || []).filter((c) => c.platform === 'instagram' && c.empresa);
  const grupos = PZ_EMPRESAS.map((e) => {
    const deEmpresa = contas.filter((c) => c.empresa === e.id);
    if (!deEmpresa.length) return '';
    const opcoes = deEmpresa.map((c) =>
      `<option value="${pzEsc(c.id)}" data-empresa="${e.id}"${c.id === conta && e.id === emp.id ? ' selected' : ''}>${pzEsc(pzNomeConta(c))}</option>`).join('');
    return `<optgroup label="${pzEsc(e.nome)}">${opcoes}</optgroup>`;
  }).join('');
  const seletor = contas.length
    ? `<label class="pz-rotulo">Conta das análises
         <select class="pz-campo pequeno" aria-label="Conta das análises" onchange="pzEscolherConta(this)">${grupos}</select></label>`
    : '';
  return `<div class="pz-barra-conta">${seletor}<button type="button" class="pz-btn fantasma sm" onclick="pzSubir('contas')">⚙ Configurações</button></div>`;
}

// Publicar: o mesmo seletor, acima do conteúdo. Sem contas ou com erro na API, o conteúdo aparece sozinho.
async function pzSeletorPublicar(emp, tok) {
  const contas = await pzContas();
  if (tok !== PZ.token || !contas.ok) return;
  const el = document.getElementById('pz-publicar-conta');
  if (el) el.innerHTML = pzBarraConta(emp, contas.dados, pzContaDaEmpresa(contas.dados, emp.id));
}

function pzEscolherConta(select) {
  const opcao = select.options[select.selectedIndex];
  const empresa = opcao.dataset.empresa;
  PZ.contaPor[empresa] = select.value;
  if (empresa === PZ.empresa) { pzRender(); return; }
  PZ.sub[empresa] = pzSubAtual(); // a outra empresa abre na mesma aba (no Publicar, o Publicar dela)
  go(empresa, document.querySelector(`.tab[data-p="${empresa}"]`));
}

function pzTrocarContaEmpresa(id, conta) {
  PZ.contaPor[id] = conta;
  pzRender();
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
    el.innerHTML = pzVazio('📸', `${emp.nome} ainda não tem conta do Instagram`,
      'Em Configurações, escolha a empresa da conta do Instagram. Depois disso, esta aba mostra a análise da empresa.',
      '<button type="button" class="pz-btn primario" onclick="pzIr(\'contas\')">Ir para Configurações</button>');
    return;
  }
  if (sub === 'visao') return pzSecVisao(el, emp, dados, conta, tok);
  if (sub === 'publico') return pzSecPublico(el, emp, dados, conta, tok);
  if (sub === 'publicacoes') return pzSecPublicacoes(el, emp, dados, conta, tok);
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
    el.innerHTML = pzBarraConta(emp, dados, conta) + pzVazio('⏳', 'Sem métricas neste período',
      'Ainda não há dados sincronizados para esta conta no período. Sincronize em Configurações ou escolha outro período.',
      '<button type="button" class="pz-btn primario" onclick="pzIr(\'contas\')">Ir para Configurações</button>');
    return;
  }
  el.innerHTML = pzBarraConta(emp, dados, conta) + pzHtmlVisao(d, lista);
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
    : pzVazio('🖼️', 'Sem publicações medidas', 'Quando as publicações do período forem sincronizadas, a média por formato aparece aqui.');
  const cardHorarios = horarios && horarios.suficiente
    ? pzRanking(horarios.top.map((x) => ({ rotulo: `${x.dia} · ${String(x.hora).padStart(2, '0')}h`, valor: x.media })), (v) => fmtD(v), ' interações')
    : pzVazio('🕒', 'Horários ainda sem base', `Precisa de pelo menos 10 publicações com medição. Hoje há ${horarios ? horarios.posts : 0}.`);
  const top = pubs.length
    ? `<div class="pz-card s12"><div class="pz-card-h"><div><h3>Publicações que mais engajaram</h3><small>Entre as publicações sincronizadas do período</small></div>
        <button type="button" class="pz-btn fantasma sm" onclick="pzSubir('publicacoes')">Ver todas</button></div>
        <div class="pz-posts">${AnInsights.topPublicacoes(pubs, 3).map((p) => pzPostCard(p, Math.max(...pubs.map((x) => x.engajamento || 0), 1))).join('')}</div></div>`
    : '';
  return `<div class="pz-grid">
    ${pzHtmlDestaques(destaques)}
    ${pzKpi('Alcance', fmtI(t.alcance), { delta: AnInsights.variacao(t.alcance, a.alcance), serie: por('alcance'), cor: '#6D4AFF' })}
    ${pzKpi('Visualizações', fmtI(t.visualizacoes), { delta: AnInsights.variacao(t.visualizacoes, a.visualizacoes), serie: por('visualizacoes'), cor: '#0EA5E9' })}
    ${pzKpi('Engajamento', fmtI(t.engajamento), { delta: AnInsights.variacao(t.engajamento, a.engajamento), serie: por('engajamento'), cor: '#FF5FA2' })}
    ${pzKpi('Seguidores', m.seguidoresFim == null ? 'n/d' : fmtI(m.seguidoresFim), { sub: m.saldoSeguidores == null ? 'saldo indisponível' : `saldo ${AnInsights.fmtSinal(m.saldoSeguidores, 0)} no período`, serie: por('seguidores'), cor: '#12B76A' })}
    <div class="pz-card s8">
      <div class="pz-card-h"><div><h3>Evolução</h3><small>${AnInsights.diaCurto(m.ini)} a ${AnInsights.diaCurto(m.fim)} · ${m.dias || 0} dias</small></div>
        <div class="pz-seg" role="group" aria-label="Métrica do gráfico">${seg}</div></div>
      <div class="pz-chart alto"><canvas id="pz-ch-evo" role="img" aria-label="Evolução da métrica escolhida no período"></canvas></div>
    </div>
    <div class="pz-card s4">
      <div class="pz-card-h"><div><h3>Seguidores</h3><small>Total das contas, dia a dia</small></div></div>
      <div class="pz-chart alto"><canvas id="pz-ch-seg" role="img" aria-label="Seguidores ao longo do período"></canvas></div>
    </div>
    <div class="pz-card s5"><div class="pz-card-h"><div><h3>Formatos que rendem</h3><small>Média de interações por publicação</small></div></div>${cardTipos}</div>
    <div class="pz-card s7"><div class="pz-card-h"><div><h3>Melhores horários</h3><small>Horário de Brasília, com base nas suas publicações</small></div></div>${cardHorarios}</div>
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
  const d = m.dados;
  const p = d.publico;
  const cabeca = pzBarraConta(emp, dados, conta);
  if (!p) { el.innerHTML = cabeca + pzVazio('👥', 'Público ainda não disponível', 'A Meta só informa a composição dos seguidores quando a conta tem 100 seguidores ou mais.'); return; }
  el.innerHTML = cabeca + `<div class="pz-grid">
    <div class="pz-card s6"><div class="pz-card-h"><div><h3>Faixa etária</h3><small>% dos seguidores · atualizado em ${AnInsights.diaCurto(p.snapshot)}</small></div></div>
      ${p.idade && p.idade.length ? pzRanking(p.idade.map((x) => ({ rotulo: x.rotulo, valor: x.pct })), (v) => fmtD(v), '%') : '<span class="muted">Sem dado</span>'}</div>
    <div class="pz-card s6"><div class="pz-card-h"><div><h3>Gênero</h3><small>% dos seguidores</small></div></div>
      ${p.genero && p.genero.length ? '<div class="pz-chart baixo"><canvas id="pz-ch-gen" role="img" aria-label="Seguidores por gênero"></canvas></div>' : '<span class="muted">Sem dado</span>'}</div>
    <div class="pz-card s6"><div class="pz-card-h"><div><h3>Cidades</h3><small>As mais frequentes</small></div></div>
      ${p.cidades && p.cidades.length ? pzRanking(p.cidades.map((x) => ({ rotulo: x.rotulo, valor: x.pct })), (v) => fmtD(v), '%') : '<span class="muted">Sem dado</span>'}</div>
    <div class="pz-card s6"><div class="pz-card-h"><div><h3>Países</h3><small>Os mais frequentes</small></div></div>
      ${p.paises && p.paises.length ? pzRanking(p.paises.map((x) => ({ rotulo: x.rotulo, valor: x.pct })), (v) => fmtD(v), '%') : '<span class="muted">Sem dado</span>'}</div>
  </div>`;
  pzDesenharGraficos('publico', d, []);
}

// ── Publicações ──────────────────────────────────────────────────────────────
// Comentários recebidos nos seus posts: a fila para responder (Fase 2).
// Ler e aprovar funciona já. Enviar só aparece com o envio ligado, depois da liberação da Meta.
function pzBoxRespostas() {
  if (!pzPode('viewer')) return '';
  setTimeout(pzRespostasCarregar, 0);
  return `<div class="pz-card s12" style="margin-bottom:16px">
    <div class="pz-card-h"><div><h3>Comentários para responder</h3><small>Os comentários dos seus posts mais recentes. Você revisa cada resposta antes de sair.</small></div>
      ${pzPode('editor') ? '<button type="button" class="pz-btn primario sm" onclick="pzRespostasSincronizar()">Buscar comentários</button>' : ''}</div>
    <div id="pz-resp-lista"><div class="pz-skel" style="min-height:60px"></div></div>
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
  const aviso = d.envioLigado ? '' : pzAviso('info', 'Envio desligado', 'As respostas podem ser escritas e aprovadas aqui. Elas só saem depois que a Meta liberar a permissão de comentários.');
  if (!linhas.length) return aviso + pzVazio('💬', 'Nenhum comentário para responder', 'Clique em Buscar comentários para ler os posts mais recentes.');
  return aviso + linhas.map((l) => {
    const id = pzEsc(l.id);
    return `<div class="pz-post" style="padding:14px;margin-top:10px">
      <div class="pz-form" style="align-items:center;justify-content:space-between"><b>@${pzEsc(l.comment_usuario || 'alguém')}</b><span class="pz-pill">${pzEsc(l.categoria)}</span></div>
      <p style="margin:8px 0">${pzEsc(l.comment_texto)}</p>
      <textarea class="pz-campo" rows="2" style="width:100%" id="pz-resp-${id}">${pzEsc(l.rascunho || '')}</textarea>
      <div class="pz-form" style="margin-top:8px">
        <button type="button" class="pz-btn fantasma sm" onclick="pzRespostaAcao('${id}','editar')">Salvar texto</button>
        ${l.status === 'pendente' ? `<button type="button" class="pz-btn primario sm" onclick="pzRespostaAcao('${id}','aprovar')">Aprovar</button>` : ''}
        <button type="button" class="pz-btn fantasma sm" onclick="pzRespostaAcao('${id}','descartar')">Descartar</button>
        ${d.envioLigado ? `<button type="button" class="pz-btn escuro sm" onclick="pzRespostaAcao('${id}','enviar')">Enviar</button>` : ''}
      </div>
      ${l.erro ? pzAviso('erro', 'Erro', l.erro) : ''}
    </div>`;
  }).join('');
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
  const tipos = [['', 'Todos'], ['post', 'Posts'], ['reel', 'Reels'], ['story', 'Stories'], ['carousel', 'Carrosséis'], ['video', 'Vídeos']];
  const ordens = [['data', 'Mais recentes'], ['alcance', 'Maior alcance'], ['visualizacoes', 'Mais visualizados'], ['engajamento', 'Maior engajamento']];
  const chips = tipos.map(([v, t]) => `<button type="button" class="pz-chipbtn ${PZ.filtroPub.tipo === v ? 'on' : ''}" onclick="pzFiltroPub('tipo','${v}')">${t}</button>`).join('');
  const ordem = `<label class="pz-rotulo" style="flex-direction:row;align-items:center;gap:8px">Ordenar
      <select class="pz-campo pequeno" onchange="pzFiltroPub('ordem', this.value)">${ordens.map(([v, t]) => `<option value="${v}"${PZ.filtroPub.ordem === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
  const barra = `<div class="pz-card s12" style="padding:14px 16px;margin-bottom:16px"><div class="pz-form" style="align-items:center;justify-content:space-between"><div class="pz-chips">${chips}</div>${ordem}</div></div>`;
  const cabeca = pzBarraConta(emp, dados, conta) + pzBoxRespostas() + pzBoxDM();
  if (!res.ok) { el.innerHTML = cabeca + barra + pzAviso('erro', 'Não foi possível carregar as publicações', res.erro); return; }
  const lista = res.dados.publicacoes || [];
  PZ.listaPub = lista;
  const concR = await pzConcorrentes();
  if (tok !== PZ.token) return;
  if (!lista.length) { el.innerHTML = cabeca + barra + pzVazio('🖼️', 'Nenhuma publicação com estes filtros', 'Troque o tipo ou sincronize as contas em Configurações.'); return; }
  const max = Math.max(...lista.map((p) => p.engajamento || 0), 1);
  el.innerHTML = cabeca + barra + pzHtmlViral(lista, concR, emp) + pzBoxAuditoria() + `<div class="pz-posts">${lista.slice(0, 60).map((p) => pzPostCard(p, max)).join('')}</div>
    <div class="muted" style="font-size:12px;margin-top:14px">Até 60 publicações mais recentes. A ordenação vale para estas publicações.</div>`;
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
  const comparacao = `<div class="pz-form" style="gap:22px;margin-bottom:10px">
      <div><b>${mediaSeus == null ? 'n/d' : fmtI(mediaSeus)}</b> <span class="muted">média de visualizações dos seus Reels (${seus.length})</span></div>
      <div><b>${mediaConc == null ? 'n/d' : fmtI(mediaConc)}</b> <span class="muted">média dos Reels dos concorrentes com dado (${comDado.length})</span></div>
    </div>`;
  let corpo;
  if (!d.suficiente) corpo = pzAviso('info', 'Poucas publicações medidas', 'Preciso de pelo menos 4 publicações com visualizações para comparar com a sua mediana.');
  else if (!d.itens.length) corpo = `<div class="muted" style="font-size:13px">Nenhuma publicação passou de 1,5 vez a sua mediana de ${fmtI(d.mediana)} visualizações.</div>`;
  else corpo = `<ol style="margin:0;padding-left:18px;display:grid;gap:8px">${d.itens.map((p) => `<li style="font-size:13px">${pzEsc(p.tipoLabel)} · ${AnInsights.dataHora(p.publicadoEm)} · <b>${fmtI(p.valor)}</b> visualizações, ${p.vezesMediana}× a mediana${p.formula ? ` · fórmula: <b>${pzEsc(p.formula)}</b>` : ''}${p.permalink ? ` · <a href="${pzEsc(p.permalink)}" target="_blank" rel="noopener">abrir</a>` : ''}</li>`).join('')}</ol>`;
  return `<div class="pz-card s12" style="margin-bottom:16px">
    <div class="pz-card-h"><div><h3>O que se destacou</h3><small>Publicações acima de 1,5 vez a sua mediana de visualizações. Nada é estimado. A fórmula de gancho vem da primeira linha da legenda, só em Reels.${d.suficiente ? ` Mediana: ${fmtI(d.mediana)}.` : ''}</small></div></div>
    ${comparacao}${corpo}<div style="margin-top:12px"><button type="button" class="pz-btn fantasma sm" onclick="pzSwipeFileCsv()">Baixar swipe file (CSV)</button></div>
  </div>`;
}

// ig-audit: post-mortem das publicações carregadas, com a IA (só lê os números sincronizados).
function pzBoxAuditoria() {
  if (!pzPode('editor')) return '';
  return `<div class="pz-card s12" style="margin-bottom:16px">
    <div class="pz-card-h"><div><h3>Análise com IA</h3><small>Diz o que funcionou, o que parar de fazer e o que testar, usando só os números das publicações acima.</small></div>
      <button type="button" class="pz-btn primario sm" onclick="pzAuditoriaIA()">Analisar com IA</button></div>
    <div id="pz-aud-saida"></div>
  </div>`;
}

async function pzAuditoriaIA() {
  const saida = document.getElementById('pz-aud-saida');
  const lista = PZ.listaPub || [];
  if (lista.length < 4) { saida.innerHTML = pzAviso('info', 'Poucas publicações', 'Preciso de pelo menos 4 publicações com números para analisar.'); return; }
  const linhas = lista.slice(0, 30).map((p, i) => `#${i + 1} | ${p.tipoLabel} | ${p.publicadoEm ? AnInsights.dataHora(p.publicadoEm) : 'sem data'} | alcance ${p.alcance ?? 'n/d'} | visualizações ${p.visualizacoes ?? 'n/d'} | curtidas ${p.curtidas ?? 'n/d'} | comentários ${p.comentarios ?? 'n/d'} | legenda: ${String(p.legenda || '').slice(0, 120)}`);
  saida.innerHTML = '<div class="pz-skel" style="min-height:70px"></div>';
  const r = await pzApi('escrita', { corpo: { tipo: 'auditoria', pedido: `Publicações (mais recentes primeiro):\n${linhas.join('\n')}` } });
  if (!r.ok) { saida.innerHTML = pzAviso('erro', 'Não foi possível analisar', r.erro); return; }
  saida.innerHTML = `<div style="white-space:pre-line;font-size:14px;line-height:1.55;margin-top:12px">${pzEsc(r.dados.texto)}</div>`
    + (r.dados.notas || []).map((n) => pzAviso('info', 'Atenção', n)).join('');
}

// ig-profile: auditoria do perfil com o que a API mostra. Itens que a API não mostra ficam fora da nota.
function pzBoxPerfil(contaId) {
  if (!contaId || !pzPode('viewer')) return '';
  return `<div class="pz-card s12" style="margin-bottom:16px">
    <div class="pz-card-h"><div><h3>Perfil do Instagram</h3><small>Nota com o que a API mostra: nome, bio, link, usuário e atividade. Destaques, posts fixados e capas não aparecem na API, então não entram na nota.</small></div>
      <button type="button" class="pz-btn primario sm" onclick="pzPerfilAuditar('${pzEsc(contaId)}')">Auditar perfil</button></div>
    <div id="pz-perfil-saida"></div>
  </div>`;
}

async function pzPerfilAuditar(contaId) {
  const saida = document.getElementById('pz-perfil-saida');
  saida.innerHTML = '<div class="pz-skel" style="min-height:90px"></div>';
  const r = await pzApi('perfil', { query: { conta: contaId } });
  if (!r.ok) { saida.innerHTML = pzAviso('erro', 'Não foi possível auditar o perfil', r.erro); return; }
  const d = r.dados;
  PZ.perfilAtual = d;
  PZ.perfilConta = contaId;
  const itens = d.itens.map((i) => `<li style="margin:6px 0"><b>${pzEsc(i.titulo)}</b>: <span class="pz-pill ${i.status === 'ok' ? 'ok' : i.status === 'parcial' ? 'warn' : 'bad'}">${i.pontos}/${i.max}</span>${i.dica ? ` <span class="muted">${pzEsc(i.dica)}</span>` : ''}</li>`).join('');
  const naoVer = d.naoVerificados.map((i) => i.titulo).join(', ');
  saida.innerHTML = `<div style="display:flex;gap:14px;align-items:baseline;margin-top:12px"><b style="font-size:34px">${d.nota}</b><span class="muted">de 100, nos itens que a API mostra</span></div>
    <ul style="margin:10px 0 0;padding-left:18px">${itens}</ul>
    <div class="muted" style="font-size:12px;margin-top:10px">Não verificado pela API (fora da nota): ${pzEsc(naoVer)}.</div>
    <div class="pz-form" style="margin-top:14px;flex-direction:column;align-items:stretch">
      <label class="pz-rotulo">Quer acrescentar algo? (opcional)
        <textarea class="pz-campo" id="pz-perfil-oferta" rows="3" maxlength="600" placeholder="Ex.: aulas experimentais grátis esta semana"></textarea></label>
      <button type="button" class="pz-btn fantasma sm" style="align-self:flex-start" onclick="pzPerfilBio()">Sugerir bio com IA</button>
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
  alvo.innerHTML = '<div class="pz-card" style="margin-top:12px"><b>Sugestão de bio</b>'
    + '<div id="pz-bio-texto" style="white-space:pre-line;margin-top:6px">' + pzEsc(texto) + '</div>'
    + '<div class="muted" style="font-size:12px;margin-top:6px">' + [...texto].length + ' caracteres. Confira e copie para o Instagram.</div>'
    + '<button type="button" class="pz-btn fantasma sm" style="margin-top:8px" onclick="pzCopiarBio()">Copiar</button>'
    + (r.dados.notas || []).map((n) => pzAviso('info', 'Confira', n)).join('')
    + '</div>';
  alvo.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function pzCopiarBio() {
  const el = document.getElementById('pz-bio-texto');
  if (el && navigator.clipboard) navigator.clipboard.writeText(el.textContent);
}

// Mensagens diretas (Fase 2): só quem escreveu nas últimas 24 horas. Enviar depende da liberação da Meta.
function pzBoxDM() {
  if (!pzPode('viewer')) return '';
  setTimeout(pzDMCarregar, 0);
  return `<div class="pz-card s12" style="margin-bottom:16px">
    <div class="pz-card-h"><div><h3>Mensagens diretas para responder</h3><small>Só quem escreveu nas últimas 24 horas. Nada de prospecção: a resposta sempre parte de uma mensagem recebida.</small></div>
      ${pzPode('editor') ? '<button type="button" class="pz-btn primario sm" onclick="pzDMSincronizar()">Buscar mensagens</button>' : ''}</div>
    <div id="pz-dm-lista"><div class="pz-skel" style="min-height:60px"></div></div>
  </div>`;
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
  const aviso = d.envioLigado ? '' : pzAviso('info', 'Envio desligado', 'As respostas podem ser escritas e aprovadas aqui. Elas só saem depois que a Meta liberar a permissão de mensagens.');
  if (!linhas.length) return aviso + pzVazio('✉️', 'Nenhuma mensagem para responder', 'Clique em Buscar mensagens. Só aparecem mensagens recebidas nas últimas 24 horas.');
  return aviso + linhas.map((l) => {
    const id = pzEsc(l.id);
    const ate = AnInsights.dataHora(new Date(Date.parse(l.recebida_em) + 24 * 3600 * 1000).toISOString());
    return `<div class="pz-post" style="padding:14px;margin-top:10px">
      <div class="pz-form" style="align-items:center;justify-content:space-between"><b>@${pzEsc(l.remetente_nome || 'alguém')}</b><span class="pz-pill">${pzEsc(l.categoria)}</span></div>
      <p style="margin:8px 0">${pzEsc(l.mensagem_texto)}</p>
      <div class="muted" style="font-size:12px">Responda até ${pzEsc(ate)}</div>
      <textarea class="pz-campo" rows="2" style="width:100%;margin-top:6px" id="pz-dm-${id}">${pzEsc(l.rascunho || '')}</textarea>
      <div class="pz-form" style="margin-top:8px">
        <button type="button" class="pz-btn fantasma sm" onclick="pzDMAcao('${id}','editar')">Salvar texto</button>
        ${l.status === 'pendente' ? `<button type="button" class="pz-btn primario sm" onclick="pzDMAcao('${id}','aprovar')">Aprovar</button>` : ''}
        <button type="button" class="pz-btn fantasma sm" onclick="pzDMAcao('${id}','descartar')">Descartar</button>
        ${d.envioLigado ? `<button type="button" class="pz-btn escuro sm" onclick="pzDMAcao('${id}','enviar')">Enviar</button>` : ''}
      </div>
      ${l.erro ? pzAviso('erro', 'Erro', l.erro) : ''}
    </div>`;
  }).join('');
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
  const suficiente = h && h.suficiente;
  el.innerHTML = pzBarraConta(emp, dados, conta) + `<div class="pz-grid">
    <div class="pz-card s7"><div class="pz-card-h"><div><h3>Quando o público responde melhor</h3><small>Média de interações por horário (Brasília)</small></div></div>
      ${suficiente
        ? pzRanking(h.top.map((x) => ({ rotulo: `${x.dia} · ${String(x.hora).padStart(2, '0')}h (${x.posts} publicações)`, valor: x.media })), (v) => fmtD(v), ' interações')
        : pzVazio('🕒', 'Ainda sem base para ranking', `Precisa de pelo menos 10 publicações com medição. Hoje há ${h ? h.posts : 0}.`)}
    </div>
    <div class="pz-card s5"><div class="pz-card-h"><div><h3>Como usar</h3><small>Para o calendário de postagem</small></div></div>
      <div class="pz-lista">
        <div class="pz-item"><div class="pz-item-txt"><b>Comece pelo topo</b><small>O primeiro horário é a média mais alta do período.</small></div></div>
        <div class="pz-item"><div class="pz-item-txt"><b>Teste fora do topo</b><small>Publicar em outro horário ajuda a confirmar o padrão.</small></div></div>
        <div class="pz-item"><div class="pz-item-txt"><b>Amostra pequena</b><small>Com poucas publicações, uma só pode mudar a ordem.</small></div></div>
      </div></div>
  </div>`;
}

// Gráficos da visão geral e do público, depois que o HTML está no lugar.
function pzDesenharGraficos(sub, m, pubs) {
  const serie = m.serie || [];
  const labels = serie.map((d) => AnInsights.diaCurto(d.data));
  if (sub === 'visao') {
    const k = PZ.metrica;
    const cor = { alcance: '#6D4AFF', visualizacoes: '#0EA5E9', engajamento: '#FF5FA2', cliques: '#F59E0B' }[k] || '#6D4AFF';
    pzGrafico('pz-ch-evo', {
      type: 'line',
      data: { labels, datasets: [{ data: serie.map((d) => d[k]), borderColor: cor, borderWidth: 2.5, tension: 0.38, pointRadius: serie.length > 45 ? 0 : 3, pointHoverRadius: 6, fill: true,
        backgroundColor: (c) => { const g = c.chart.ctx.createLinearGradient(0, 0, 0, c.chart.height); g.addColorStop(0, cor + '44'); g.addColorStop(1, cor + '00'); return g; } }] },
      options: pzOpcoes()
    });
    pzGrafico('pz-ch-seg', {
      type: 'line',
      data: { labels, datasets: [{ data: serie.map((d) => d.seguidores), borderColor: '#12B76A', borderWidth: 2.5, tension: 0.35, pointRadius: 0, fill: true,
        backgroundColor: (c) => { const g = c.chart.ctx.createLinearGradient(0, 0, 0, c.chart.height); g.addColorStop(0, 'rgba(18,183,106,.28)'); g.addColorStop(1, 'rgba(18,183,106,0)'); return g; } }] },
      options: pzOpcoes({ zero: false })
    });
  }
  if (sub === 'publico' && m.publico && m.publico.genero && m.publico.genero.length) {
    pzGrafico('pz-ch-gen', {
      type: 'doughnut',
      data: { labels: m.publico.genero.map((x) => x.rotulo), datasets: [{ data: m.publico.genero.map((x) => x.pct), backgroundColor: ['#6D4AFF', '#FF5FA2', '#CBD0E0'], borderWidth: 0, hoverOffset: 6 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: '68%', plugins: { legend: { position: 'bottom', labels: { color: '#4A4F6A', usePointStyle: true, boxWidth: 8 } }, tooltip: { callbacks: { label: (c) => ' ' + c.label + ': ' + c.parsed + '%' } } } }
    });
  }
}

// ── Concorrentes (de cada empresa) ───────────────────────────────────────────
function pzCardConcorrente(c, emp) {
  const u = c.ultimo;
  const hist = (c.historico || []).map((h) => h.seguidores);
  const linha = AnInsights.caminhoLinha(hist, 240, 44, 2);
  const tipos = u && u.tipos ? Object.entries(u.tipos).filter(([, n]) => n > 0)
    .map(([k, n]) => `<span class="pz-pill info">${pzEsc(AnInsights.ROTULO_TIPO[k] || k)} ${n}</span>`).join(' ') : '';
  return `<article class="pz-card s4 pz-cartao" style="--c:${emp.cor}">
    <div class="pz-cartao-topo"><span class="pz-empresa-ico" aria-hidden="true">${pzEsc((c.handle || '?').charAt(0).toUpperCase())}</span>
      <div style="min-width:0"><h3>@${pzEsc(c.handle)}</h3><small>${pzEsc(c.displayName || 'sem nome')}</small></div></div>
    ${u ? `<div class="pz-num">
        <div><b>${fmtI(u.seguidores)}</b><span>seguidores</span></div>
        <div><b>${fmtI(u.publicacoes30d)}</b><span>posts em 30 dias</span></div>
        <div><b>${u.engajamentoMedio == null ? 'n/d' : fmtD(u.engajamentoMedio)}</b><span>engajamento médio</span></div>
        <div><b>${fmtI(u.totalPublicacoes)}</b><span>posts no total</span></div>
      </div>
      ${linha ? `<svg class="pz-spark" viewBox="0 0 240 44" preserveAspectRatio="none" aria-hidden="true"><path d="${linha}" fill="none" stroke="${emp.cor}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>` : ''}
      ${tipos ? `<div class="pz-chips">${tipos}</div>` : ''}
      ${u.reelsComViews ? `<div class="muted" style="font-size:12px">Reels: média de ${fmtI(u.visualizacoesReelsMedia)} visualizações (${u.reelsComViews} Reels). Inclui pagas e orgânicas.</div>` : ''}
      <div class="muted" style="font-size:12px">Atualizado ${AnInsights.dataHora(u.capturadoEm)}</div>`
      : '<span class="pz-pill warn">Ainda sem consulta</span>'}
    ${pzPode('editor') ? `<button type="button" class="pz-btn fantasma sm" style="align-self:flex-start" onclick="pzConcRemover('${c.id}','${pzEsc(c.handle)}')">Remover</button>` : ''}
  </article>`;
}

// Comentário para outra conta: a Meta não deixa o app comentar em posts de terceiros.
// Você cola a legenda, o app gera o texto, e você copia e publica você mesmo.
function pzBoxComentario() {
  if (!pzPode('editor')) return '';
  return `<div class="pz-card s12" style="margin-bottom:16px">
    <div class="pz-card-h"><div><h3>Comentário para outra conta</h3><small>O app não comenta em posts de outras contas. Cole a legenda do post, gere o comentário e publique você mesmo.</small></div></div>
    <div class="pz-form">
      <label class="pz-rotulo" style="flex:1 1 100%">Legenda do post
        <textarea class="pz-campo" id="pz-com-legenda" rows="3" maxlength="2200" placeholder="Cole aqui a legenda do post"></textarea></label>
      <button type="button" class="pz-btn primario" onclick="pzGerarComentario()">Gerar comentário</button>
    </div>
    <div id="pz-com-saida"></div>
  </div>`;
}

async function pzGerarComentario() {
  const legenda = (document.getElementById('pz-com-legenda').value || '').trim();
  const saida = document.getElementById('pz-com-saida');
  if (!legenda) { saida.innerHTML = pzAviso('info', 'Cole a legenda', 'Preciso do texto do post para escrever um comentário que faça sentido.'); return; }
  saida.innerHTML = '<div class="pz-skel" style="min-height:70px"></div>';
  const r = await pzApi('escrita', { corpo: { tipo: 'comentario', pedido: legenda } });
  if (!r.ok) { saida.innerHTML = pzAviso('erro', 'Não foi possível gerar o comentário', r.erro); return; }
  const avisos = (r.dados.avisos || []).map((a) => pzAviso('info', a.trecho, a.dica)).join('');
  saida.innerHTML = `<textarea class="pz-campo" id="pz-com-texto" rows="3" style="margin-top:12px;width:100%">${pzEsc(r.dados.texto)}</textarea>${avisos}
    <button type="button" class="pz-btn fantasma" onclick="pzCopiarComentario()">Copiar</button>`;
}

function pzCopiarComentario() {
  const campo = document.getElementById('pz-com-texto');
  if (!campo) return;
  campo.select();
  if (navigator.clipboard) navigator.clipboard.writeText(campo.value);
}

async function pzSecConcorrentes(el, emp, dados, tok) {
  const r = await pzConcorrentes();
  if (tok !== PZ.token) return;
  if (!r.ok) { el.innerHTML = pzAviso('erro', 'Não foi possível carregar os concorrentes', r.erro); return; }
  const todos = r.dados.concorrentes || [];
  const meus = todos.filter((c) => c.empresa === emp.id);
  const semEmpresa = todos.filter((c) => !c.empresa);
  const acoes = pzPode('editor') ? '<button type="button" class="pz-btn fantasma" onclick="pzConcSincronizar()">Atualizar agora</button>' : '';
  const topo = pzCabecalho('Concorrentes', `Perfis profissionais que ${emp.nome} acompanha. Dados públicos, atualizados todo dia, às 08h, e pelo botão.`, acoes);
  const form = pzPode('editor')
    ? `<div class="pz-card s12" style="margin-bottom:16px"><form class="pz-form" onsubmit="pzConcAdicionar(event, '${emp.id}')">
         <label class="pz-rotulo" style="flex:2 1 220px">Perfil do concorrente
           <input class="pz-campo" id="pz-conc-h" required maxlength="31" placeholder="@perfil" autocomplete="off"></label>
         <label class="pz-rotulo" style="flex:1 1 180px">Nome (opcional)
           <input class="pz-campo" id="pz-conc-n" maxlength="80" placeholder="Como você chama"></label>
         <button type="submit" class="pz-btn primario">Adicionar</button>
       </form><div class="muted" style="font-size:12px;margin-top:10px">Só entra conta profissional (comercial ou criador) e pública. A Meta confirma antes de salvar.</div></div>`
    : '';
  const aviso = r.dados.avisoConsulta ? pzAviso('info', 'Consulta indisponível', r.dados.avisoConsulta) : '';
  const extra = semEmpresa.length ? pzAviso('info', `${semEmpresa.length} concorrente(s) sem empresa`, 'Ligue cada um a uma empresa na aba Configurações, para aparecer aqui.') : '';
  el.innerHTML = topo + aviso + extra + form + pzBoxComentario() + (meus.length
    ? `<div class="pz-grid">${meus.map((c) => pzCardConcorrente(c, emp)).join('')}</div>`
    : pzVazio('🎯', `Nenhum concorrente de ${emp.nome}`, 'Cadastre um perfil profissional para comparar alcance, frequência e engajamento.'));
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
  if (!confirm(`Remover @${handle}? O histórico dela também será apagado.`)) return;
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
  const ids = pzIgDaEmpresa(dados, emp.id).map((c) => c.id);
  if (!ids.includes(PZ.rel.conta)) PZ.rel.conta = conta;
  if (tok !== PZ.token) return;
  const ig = pzIgDaEmpresa(dados, emp.id);
  const tipos = [['semanal', 'Semanal · 7 dias'], ['mensal', 'Mensal · mês anterior'], ['personalizado', 'Personalizado']];
  const datas = PZ.rel.tipo === 'personalizado'
    ? `<div class="pz-form"><label class="pz-rotulo">Início<input class="pz-campo" type="date" id="pz-rel-ini" value="${PZ.rel.ini}"></label>
       <label class="pz-rotulo">Fim<input class="pz-campo" type="date" id="pz-rel-fim" value="${PZ.rel.fim}"></label></div>` : '';
  const opcoes = ig.map((c) => `<option value="${pzEsc(c.id)}"${c.id === PZ.rel.conta ? ' selected' : ''}>${pzEsc(pzNomeConta(c))}</option>`).join('');
  const config = `<div class="pz-card s4"><div class="pz-card-h"><div><h3>Montar relatório</h3><small>Lê só os dados sincronizados</small></div></div>
    <div class="pz-lista" style="gap:14px">
      <div class="pz-chips">${tipos.map(([v, t]) => `<button type="button" class="pz-chipbtn ${PZ.rel.tipo === v ? 'on' : ''}" onclick="pzRelTipo('${v}')">${t}</button>`).join('')}</div>
      ${datas}
      <label class="pz-rotulo">Conta<select class="pz-campo" id="pz-rel-conta">${opcoes}</select></label>
      <button type="button" class="pz-btn primario" id="pz-rel-gerar" onclick="pzGerarRelatorio()">Gerar relatório</button>
    </div></div>`;
  const acoes = PZ.rel.relatorio ? `<div class="pz-ph-acoes" style="margin-bottom:12px"><button type="button" class="pz-btn fantasma sm" onclick="pzBaixarCsv()">Baixar CSV</button><button type="button" class="pz-btn escuro sm" onclick="window.print()">Salvar como PDF</button></div>` : '';
  const saida = PZ.rel.relatorio
    ? `<div class="pz-card s8" style="padding:0;background:transparent;border:0;box-shadow:none">${acoes}<div id="pz-folha" class="pz-folha">${pzHtmlRelatorio(PZ.rel.relatorio)}</div></div>`
    : `<div class="pz-card s8">${pzVazio('📄', 'Nenhum relatório gerado', 'Escolha o período e clique em Gerar relatório. O relatório traz os números, a comparação com o período anterior e o que a API não mostra.')}</div>`;
  el.innerHTML = pzCabecalho('Relatórios', `Relatório de ${emp.nome}, com os números do período e a comparação com o anterior.`) + `<div class="pz-grid">${config}${saida}</div>`;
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
    <div class="sub">Período ${AnInsights.diaCurto(r.periodo.ini)} a ${AnInsights.diaCurto(r.periodo.fim)} (${r.periodo.dias} dias) · anterior ${AnInsights.diaCurto(r.periodoAnterior.ini)} a ${AnInsights.diaCurto(r.periodoAnterior.fim)}</div>
    <div class="sub">Escopo: ${pzEsc(r.escopo)} · Gerado em ${AnInsights.dataHora(r.geradoEm)}</div>
    ${r.semDados ? '<div class="sub" style="color:#B42318;margin-top:8px">Sem dados sincronizados neste período. Os números aparecem como n/d.</div>' : ''}
    <h3>Indicadores</h3><div class="pz-kpis">${kpis}</div>
    ${diario}${pubs}${lim}`;
}

// ── Inteligência (análise com IA, da conta da empresa) ───────────────────────
async function pzSecIA(el, emp, dados, conta, tok) {
  const hist = await pzIAHist();
  if (tok !== PZ.token) return;
  const ids = pzIgDaEmpresa(dados, emp.id).map((c) => c.id);
  if (!ids.includes(PZ.ia.conta)) PZ.ia.conta = conta;
  const analises = hist.ok ? (hist.dados.analises || []).filter((a) => a.contaId && ids.includes(a.contaId)) : [];
  const p = pzPeriodo();
  const opcoes = pzIgDaEmpresa(dados, emp.id).map((c) => `<option value="${pzEsc(c.id)}"${c.id === PZ.ia.conta ? ' selected' : ''}>${pzEsc(pzNomeConta(c))}</option>`).join('');
  const podeGerar = pzPode('editor');
  const painel = `<div class="pz-card s4">
      <div class="pz-card-h"><div><h3>Gerar análise</h3><small>Período ${AnInsights.diaCurto(p.ini)} a ${AnInsights.diaCurto(p.fim)}</small></div></div>
      <div class="pz-lista" style="gap:14px">
        <label class="pz-rotulo">Conta<select class="pz-campo" onchange="pzIaConta(this.value)">${opcoes}</select></label>
        ${podeGerar
          ? `<button type="button" class="pz-btn primario" onclick="pzGerarIA()" ${PZ.ia.gerando ? 'disabled' : ''}>${PZ.ia.gerando ? 'Analisando…' : 'Gerar análise'}</button>`
          : '<div class="pz-aviso info"><div><b>Só leitura</b>Gerar uma análise é feito por editor ou mais. Você pode ler as já feitas.</div></div>'}
        <div class="muted" style="font-size:12px">A IA recebe números, médias por formato e horários. Não recebe legendas nem dados individuais de seguidores.</div>
      </div></div>`;
  const mostrar = (PZ.ia.ver && analises.find((a) => a.id === PZ.ia.ver)) || analises[0] || null;
  const corpo = mostrar ? pzHtmlAnaliseIA(mostrar) : pzVazio('🧠', 'Nenhuma análise ainda', 'Escolha a conta ao lado e gere a primeira análise do período.');
  const historico = analises.length > 1
    ? `<div class="pz-card s12"><div class="pz-card-h"><div><h3>Histórico</h3><small>Análises anteriores desta empresa</small></div></div>
       <div class="pz-chips">${analises.map((a) => `<button type="button" class="pz-chipbtn ${mostrar && a.id === mostrar.id ? 'on' : ''}" onclick="pzVerIA('${a.id}')">${AnInsights.diaCurto(a.periodo.ini)} a ${AnInsights.diaCurto(a.periodo.fim)} · ${a.status === 'ok' ? 'análise' : (a.status === 'insufficient_data' ? 'sem dados' : 'erro')} · ${AnInsights.dataHora(a.criadaEm)}</button>`).join('')}</div></div>`
    : '';
  el.innerHTML = pzCabecalho('Inteligência', `Análises em linguagem simples sobre ${emp.nome}, feitas só com os números sincronizados. Sem dado, a análise diz o que falta.`) +
    `<div class="pz-grid">${painel}<div class="pz-card s8">${corpo}</div>${historico}</div>`;
}

function pzHtmlAnaliseIA(a) {
  const an = a.analise || {};
  const lista = (titulo, itens) => (itens && itens.length
    ? `<h4 style="margin:18px 0 6px;font-size:13px;color:var(--ink2)">${titulo}</h4><ul class="pz-ia-lista">${itens.map((x) => `<li>${pzEsc(x)}</li>`).join('')}</ul>`
    : '');
  const meta = `<div class="muted" style="font-size:12px">Período ${AnInsights.diaCurto(a.periodo.ini)} a ${AnInsights.diaCurto(a.periodo.fim)} · gerada ${AnInsights.dataHora(a.criadaEm)}${a.modelo ? ' · modelo ' + pzEsc(a.modelo) : ''}</div>`;
  if (a.status === 'insufficient_data' || a.status === 'error') {
    return `${meta}<h3 style="margin-top:10px;font-size:17px">${a.status === 'error' ? 'A análise não foi gerada' : 'Dados insuficientes para analisar'}</h3>${lista('O que faltou', an.limitacoes)}`;
  }
  return `${meta}<h3 style="margin-top:10px;font-size:17px">Resumo</h3><p style="margin-top:8px;font-size:15px;line-height:1.6">${pzEsc(an.resumo || '')}</p>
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

// Topo da aba Contas: última sincronização e saída da conta.
function pzAcoesContas() {
  const ultima = pzUltimaSincronizacao();
  const sync = ultima
    ? `<span class="pz-pill ok">Sincronizado ${pzEsc(AnInsights.dataHora(ultima))}</span>`
    : '<span class="pz-pill warn">Sem sincronização ainda</span>';
  const inicial = pzEsc(((PZ.sessao && PZ.sessao.user && PZ.sessao.user.email) || '?').charAt(0).toUpperCase());
  return `${sync}<span class="pz-avatar" aria-hidden="true">${inicial}</span><button type="button" class="pz-btn fantasma sm" onclick="pzSair()">Sair</button>`;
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
  const linha = (c) => `<tr>
      <td><span class="pz-pill ${c.platform === 'instagram' ? 'roxo' : 'info'}">${c.platform === 'instagram' ? 'Instagram' : 'Facebook'}</span></td>
      <td><b>${pzEsc(pzNomeConta(c))}</b></td>
      <td>${podeAdm ? `<select class="pz-campo pequeno" aria-label="Empresa desta conta" onchange="pzDefinirEmpresa('${pzEsc(c.id)}', this.value)">${opcoesEmp(c.empresa)}</select>` : pzEsc((PZ_EMPRESAS.find((e) => e.id === c.empresa) || { nome: 'sem empresa' }).nome)}</td>
      <td><span class="pz-pill ${c.status === 'active' ? 'ok' : 'bad'}">${c.status === 'active' ? 'Ativa' : pzEsc(c.status)}</span></td>
      <td>${c.last_synced_at ? AnInsights.dataHora(c.last_synced_at) : 'nunca'}</td>
    </tr>`;
  const tabelaMinhas = minhas.length
    ? `<table class="pz-tabela"><thead><tr><th>Tipo</th><th>Conta</th><th>Empresa</th><th>Situação</th><th>Última sincronização</th></tr></thead><tbody>${minhas.map(linha).join('')}</tbody></table>`
    : pzVazio('🔌', `Nenhuma conta de ${emp.nome}`, 'Ligue uma conta do Instagram ou uma Página do Facebook a esta empresa, pela lista abaixo.');
  const aSemEmpresa = semEmpresa.length
    ? `<div class="pz-card s12"><div class="pz-card-h"><div><h3>Contas sem empresa</h3><small>Ligue cada uma à empresa dela</small></div></div>
        <table class="pz-tabela"><thead><tr><th>Tipo</th><th>Conta</th><th>Ligar a</th></tr></thead><tbody>${semEmpresa.map((c) => `<tr>
          <td><span class="pz-pill ${c.platform === 'instagram' ? 'roxo' : 'info'}">${c.platform === 'instagram' ? 'Instagram' : 'Facebook'}</span></td>
          <td><b>${pzEsc(pzNomeConta(c))}</b></td>
          <td>${podeAdm ? `<select class="pz-campo pequeno" aria-label="Ligar conta a uma empresa" onchange="pzDefinirEmpresa('${pzEsc(c.id)}', this.value)">${opcoesEmp(null)}</select>` : '<span class="muted">Só owner ou admin</span>'}</td>
        </tr>`).join('')}</tbody></table></div>`
    : '';
  const aConc = concSemEmpresa.length && podeEdit
    ? `<div class="pz-card s12"><div class="pz-card-h"><div><h3>Concorrentes sem empresa</h3><small>Ligue cada perfil a uma empresa para aparecer na aba dela</small></div></div>
        <table class="pz-tabela"><thead><tr><th>Perfil</th><th>Ligar a</th></tr></thead><tbody>${concSemEmpresa.map((c) => `<tr>
          <td><b>@${pzEsc(c.handle)}</b></td>
          <td><select class="pz-campo pequeno" aria-label="Ligar concorrente a uma empresa" onchange="pzConcDefinirEmpresa('${pzEsc(c.id)}', this.value)">${opcoesEmp(null)}</select></td>
        </tr>`).join('')}</tbody></table></div>`
    : '';
  const acoes = podeAdm
    ? `<button type="button" class="pz-btn primario" onclick="pzConectar('meta-iniciar')">Conectar Instagram / Facebook</button>
       <button type="button" class="pz-btn escuro" onclick="pzSincronizar()">Sincronizar agora</button>`
    : '<span class="muted">Só owner ou admin conectam contas e sincronizam.</span>';
  el.innerHTML = pzCabecalho('Configurações', `Contas de ${emp.nome} e a sincronização. A sincronização automática roda todo dia, às 08h (Brasília).`, pzAcoesContas()) +
    `<div class="pz-grid">
      ${pzBoxPerfil(pzContaDaEmpresa(dados, emp.id))}
      <div class="pz-card s12"><div class="pz-card-h"><div><h3>Conectar e sincronizar</h3><small>Você entra no login oficial da Meta. Nenhuma senha de rede social é pedida.</small></div></div>
        <div class="pz-chips">${acoes}</div></div>
      <div class="pz-card s12"><div class="pz-card-h"><div><h3>Contas de ${pzEsc(emp.nome)}</h3><small>Mude a empresa de uma conta pelo seletor</small></div></div>${tabelaMinhas}</div>
      ${aSemEmpresa}
      ${aConc}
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
