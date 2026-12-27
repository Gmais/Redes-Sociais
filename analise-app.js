// Análise por empresa — aplicação: sessão, organizações, dados (com cache), modo Conteúdo/Análise e casca.
// Cada aba de empresa (Academia, Sorveteria, GympulsePro) tem o painel #pa-<empresa> para o modo Análise.
// As telas de cada aba interna ficam em analise-paginas.js. Os números vêm sempre das rotas /api/analise.
// Nomes com prefixo pz/PZ para não colidir com o resto do painel.

const PZ = {
  sb: null,
  sessao: null,
  iniciado: false,
  orgs: [],
  orgsCarregadas: false,
  org: null,
  empresa: 'academia',
  secao: 'publicar',   // o que está aberto: seção do menu ou tela da análise (vale para todas as empresas)
  analise: 'visao',    // última tela da análise aberta
  periodo: { tipo: '30', ini: '', fim: '' },
  metrica: 'alcance',
  filtroPub: { tipo: '', ordem: 'data' },
  contaPor: {},
  token: 0,
  cache: {},
  voo: {},
  charts: {},
  rel: { tipo: 'semanal', ini: '', fim: '', conta: '', relatorio: null, csv: null, empresa: null, org: null },
  ia: { conta: '', ver: null, gerando: false }
};

const PZ_CHAVE_ORG = 'an_org_ativa';
const PZ_EMPRESAS = [
  { id: 'academia', nome: 'Academia', cor: '#D43400', ini: 'A' },
  { id: 'sorveteria', nome: 'Sorveteria', cor: '#00719A', ini: 'S' },
  { id: 'gympulse', nome: 'GympulsePro', cor: '#8A6800', ini: 'G' }
];
// Menu principal: [seção, ícone, nome]
const PZ_MENU = [
  ['publicar', 'enviar', 'Publicar'], ['calendario', 'calendario', 'Calendário'], ['historico', 'historico', 'Histórico'],
  ['analise', 'grafico', 'Análise'], ['contas', 'ajustes', 'Configurações']
];
// Telas dentro da Análise
const PZ_SUBS = [
  ['visao', 'Visão geral'], ['publicacoes', 'Publicações'], ['responder', 'Responder'], ['publico', 'Público'],
  ['horarios', 'Melhores horários'], ['concorrentes', 'Concorrentes'], ['relatorios', 'Relatórios'], ['ia', 'Inteligência']
];
const PZ_CONTEUDO = ['publicar', 'calendario', 'historico'];          // seções com o conteúdo do painel (index.html)
const PZ_COM_PERIODO = ['visao', 'publico', 'horarios', 'ia'];             // telas que mudam com o período
const PZ_NIVEL = { viewer: 0, editor: 1, admin: 2, owner: 3 };
// Destinos antigos (botões de ação das telas) para as abas atuais.
const PZ_ALIAS_SUB = { conexoes: 'contas', resumo: 'visao' };

const pzEmpresaAtual = () => PZ_EMPRESAS.find((e) => e.id === PZ.empresa) || PZ_EMPRESAS[0];
const pzSubAtual = () => PZ.secao;
const pzMenuDe = (sub) => (PZ_SUBS.some((s) => s[0] === sub) ? 'analise' : sub);

function pzEsc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function pzAviso(tipo, titulo, texto) {
  return `<div class="pz-aviso ${tipo}"><div><b>${pzEsc(titulo)}</b>${pzEsc(texto)}</div></div>`;
}

function pzVazio(icone, titulo, texto, acao) {
  return `<div class="pz-vazio"><div class="pz-vazio-ico">${ic(icone)}</div><h3>${pzEsc(titulo)}</h3><p>${pzEsc(texto)}</p>${acao || ''}</div>`;
}

let pzToastTimer = null;
function pzToast(texto, erro) {
  let el = document.getElementById('pz-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'pz-toast';
    el.className = 'pz-toast oculto';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = texto;
  el.className = 'pz-toast' + (erro ? ' erro' : '');
  clearTimeout(pzToastTimer);
  pzToastTimer = setTimeout(() => { el.className = 'pz-toast oculto'; }, 4800);
}

// ── Permissões ───────────────────────────────────────────────────────────────
function pzPapel() {
  const o = PZ.orgs.find((x) => x.id === PZ.org);
  return o ? o.papel : null;
}
function pzPode(minimo) {
  const p = pzPapel();
  return p != null && PZ_NIVEL[p] >= PZ_NIVEL[minimo];
}

// ── Período ──────────────────────────────────────────────────────────────────
// Até 90 dias fecha em hoje (o servidor limita aos dados completos, até ontem). Personalizado usa as datas escolhidas.
function pzPeriodo() {
  const hoje = todayBR();
  if (PZ.periodo.tipo === 'custom' && PZ.periodo.ini && PZ.periodo.fim) {
    const dias = Math.round((Date.parse(PZ.periodo.fim) - Date.parse(PZ.periodo.ini)) / 86400000) + 1;
    return { ini: PZ.periodo.ini, fim: PZ.periodo.fim, dias };
  }
  const dias = Number(PZ.periodo.tipo) || 30;
  return { ini: AnaliseDemo.addDays(hoje, -(dias - 1)), fim: hoje, dias };
}

// ── Dados: rotas com cache curto e sem busca duplicada ────────────────────────
async function pzApi(acao, opts = {}) {
  const metodo = opts.corpo !== undefined ? 'POST' : 'GET';
  const qs = new URLSearchParams({ acao });
  Object.entries(opts.query || {}).forEach(([k, v]) => { if (v !== '' && v != null) qs.set(k, v); });
  const cabecalhos = { Authorization: 'Bearer ' + PZ.sessao.access_token };
  let corpo;
  if (metodo === 'GET') {
    if (!qs.has('org')) qs.set('org', PZ.org);
  } else {
    cabecalhos['Content-Type'] = 'application/json';
    corpo = JSON.stringify({ orgId: PZ.org, ...(opts.corpo || {}) });
  }
  try {
    const r = await fetch('/api/analise?' + qs.toString(), { method: metodo, headers: cabecalhos, body: corpo });
    const dados = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, dados } : { ok: false, erro: dados.error || 'Não foi possível concluir. Tente de novo.', dados };
  } catch (e) {
    return { ok: false, erro: 'Falha de conexão. Tente de novo.', dados: {} };
  }
}

// Pedidos iguais enquanto um ainda anda compartilham a mesma resposta. Só sucesso fica no cache.
async function pzCache(chave, buscar, ttl = 60000) {
  const hit = PZ.cache[chave];
  if (hit && Date.now() - hit.t < ttl) return hit.v;
  if (PZ.voo[chave]) return PZ.voo[chave];
  const busca = (async () => {
    try {
      const v = await buscar();
      if (v && v.ok) PZ.cache[chave] = { t: Date.now(), v };
      return v;
    } finally {
      delete PZ.voo[chave];
    }
  })();
  PZ.voo[chave] = busca;
  return busca;
}
function pzLimparCache() { PZ.cache = {}; }

const pzContas = () => pzCache('contas:' + PZ.org, () => pzApi('contas'));
function pzMetricas(conta) {
  const p = pzPeriodo();
  return pzCache(`met:${PZ.org}:${p.ini}:${p.fim}:${conta || ''}`, () => pzApi('metricas', { query: { ini: p.ini, fim: p.fim, conta } }));
}
function pzPublicacoes(conta, tipo, ordem) {
  return pzCache(`pub:${PZ.org}:${conta || ''}:${tipo || ''}:${ordem || ''}`, () => pzApi('publicacoes', { query: { conta, tipo, ordem } }));
}
const pzConcorrentes = () => pzCache('conc:' + PZ.org, () => pzApi('concorrentes'), 30000);
const pzIAHist = () => pzCache('ia:' + PZ.org, () => pzApi('ia-historico'), 30000);

// Empresas: as contas ligadas a cada uma. A análise usa uma conta do Instagram por empresa.
const pzContasDaEmpresa = (dados, id) => (dados.accounts || []).filter((c) => c.empresa === id);
const pzIgDaEmpresa = (dados, id) => pzContasDaEmpresa(dados, id).filter((c) => c.platform === 'instagram');
function pzContaDaEmpresa(dados, id) {
  const ig = pzIgDaEmpresa(dados, id);
  const escolhida = ig.find((c) => c.id === PZ.contaPor[id]);
  return escolhida ? escolhida.id : (ig[0] ? ig[0].id : '');
}
const pzNomeConta = (c) => (c.username ? '@' + c.username : (c.display_name || c.external_id || 'conta'));

// ── Sessão e organizações ────────────────────────────────────────────────────
async function pzIniciar() {
  if (typeof window.supabase === 'undefined') {
    PZ.iniciado = true;
    pzTela(pzAviso('erro', 'Login indisponível', 'Não foi possível carregar o login agora. Recarregue a página.'));
    return;
  }
  if (!PZ.sb) {
    PZ.sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    PZ.sb.auth.onAuthStateChange((_evento, sessao) => {
      PZ.sessao = sessao;
      pzCarregarOrgs().then(pzRender);
    });
  }
  const { data } = await PZ.sb.auth.getSession();
  PZ.sessao = data.session;
  await pzCarregarOrgs();
  PZ.iniciado = true;
  pzRender();
}

async function pzCarregarOrgs() {
  PZ.orgs = [];
  PZ.orgsCarregadas = false;
  if (!PZ.sessao) { PZ.org = null; PZ.orgsCarregadas = true; return; }
  const { data, error } = await PZ.sb.from('organization_members').select('role, organization_id, organizations(name)');
  if (error) {
    PZ.erroOrgs = error.message;
    PZ.orgsCarregadas = true;
    return;
  }
  PZ.orgs = (data || []).map((m) => ({ id: m.organization_id, nome: m.organizations ? m.organizations.name : '—', papel: m.role }));
  let lembrada = null;
  try { lembrada = localStorage.getItem(PZ_CHAVE_ORG); } catch (e) { /* navegador sem armazenamento */ }
  PZ.org = PZ.orgs.some((o) => o.id === lembrada) ? lembrada : (PZ.orgs[0] ? PZ.orgs[0].id : null);
  PZ.orgsCarregadas = true;
}

function pzTrocarOrg(id) {
  PZ.org = id;
  try { localStorage.setItem(PZ_CHAVE_ORG, id); } catch (e) { /* vale só nesta aba */ }
  pzLimparCache();
  pzRender();
}

async function pzCriarOrg(ev) {
  ev.preventDefault();
  const nome = document.getElementById('pz-org-nome').value.trim();
  const { data, error } = await PZ.sb.rpc('create_organization', { p_name: nome });
  if (error) { pzToast('Não foi possível criar a organização: ' + error.message, true); return; }
  try { localStorage.setItem(PZ_CHAVE_ORG, data); } catch (e) { /* sem armazenamento */ }
  await pzCarregarOrgs();
  pzToast('Organização criada.');
  pzRender();
}

async function pzSair() {
  if (PZ.sb) await PZ.sb.auth.signOut();
  PZ.sessao = null;
  PZ.orgs = [];
  PZ.org = null;
  pzLimparCache();
  try { localStorage.removeItem(PZ_CHAVE_ORG); } catch (e) { /* nada a limpar */ }
  pzRender();
}

// ── Empresa aberta ──────────────────────────────────────────────────────────
// Trocar de empresa mantém a seção em que a pessoa está.
function pzAplicarEmpresa(tab) {
  if (!PZ_EMPRESAS.some((e) => e.id === tab)) return;
  if (tab !== PZ.empresa) window.scrollTo?.(0, 0);
  PZ.empresa = tab;
  PZ_EMPRESAS.forEach((e) => document.getElementById('pa-' + e.id)?.classList.toggle('on', e.id === tab));
  pzGuardarLugar();
  if (!PZ.sb) pzIniciar();
  else pzRender();
}

// Empresa e seção abertas, para voltar ao mesmo lugar quando a página recarrega nesta aba do navegador.
function pzGuardarLugar() {
  try { sessionStorage.setItem('pz_lugar', JSON.stringify({ empresa: PZ.empresa, secao: PZ.secao })); } catch (e) { /* vale só até recarregar */ }
}

// ── Casca da análise dentro da aba da empresa ────────────────────────────────
function pzTela(html) {
  pzGuardarConteudo();
  // Só a empresa atual tem análise na página: IDs como pz-pagina e os gráficos não podem repetir.
  PZ_EMPRESAS.forEach((e) => {
    if (e.id === PZ.empresa) return;
    const outra = document.getElementById('pa-' + e.id);
    if (outra) outra.innerHTML = '';
  });
  const el = document.getElementById('pa-' + PZ.empresa);
  if (el) el.innerHTML = html;
}

// Publicar e Histórico: o conteúdo fica guardado em #pz-guarda e só entra na tela na seção dele.
// Antes de cada desenho, volta para a guarda (trocar o innerHTML com ele dentro apagaria tudo).
function pzGuardarConteudo() {
  const guarda = document.getElementById('pz-guarda');
  if (!guarda) return;
  ['pz-filtro-conteudo', 'p-historico'].concat(PZ_EMPRESAS.map((e) => 'p-' + e.id)).forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (el.parentElement !== guarda) guarda.appendChild(el);
    if (id !== 'pz-filtro-conteudo') el.classList.remove('on');
  });
}

// Leva para a tela o que estava guardado: os botões na linha do título e o conteúdo da seção no corpo.
function pzMostrarConteudo(sec) {
  const raiz = document.getElementById('pa-' + PZ.empresa);
  const slot = raiz && raiz.querySelector ? raiz.querySelector('.pz-publicar-slot') : null;
  if (!slot) return;
  const acoes = raiz.querySelector('.pz-acoes-slot');
  const botoes = document.getElementById('pz-filtro-conteudo');
  if (acoes && botoes) acoes.appendChild(botoes);
  if (sec === 'calendario') {
    slot.innerHTML = '<div id="cal-body"></div>';
    renderCalendar();
    return;
  }
  const c = document.getElementById(sec === 'historico' ? 'p-historico' : 'p-' + PZ.empresa);
  if (!c) return;
  slot.appendChild(c);
  c.classList.add('on');
  if (sec === 'historico') buildHist();
}

function pzSkeletonHtml() {
  return '<div class="pz"><div class="pz-skel" style="min-height:260px"></div></div>';
}

function pzRender() {
  if (!document.getElementById('pa-' + PZ.empresa)) return;
  pzDestruirGraficos();
  pzDesenharMenu();
  if (document.body.classList) document.body.classList.toggle('sem-login', PZ.iniciado && !PZ.sessao);
  if (!PZ.iniciado) { pzTela(pzSkeletonHtml()); return; }
  if (!PZ.sessao) {
    pzTela(pzHtmlLogin());
    if (window.painelLoginEm) window.painelLoginEm(document.getElementById('pz-entrar'));
    return;
  }
  if (!PZ.orgsCarregadas) { pzTela(pzSkeletonHtml()); return; }
  if (!PZ.orgs.length) { pzTela(pzHtmlSemOrg()); return; }
  const emp = pzEmpresaAtual();
  const sub = pzSubAtual();
  const doPainel = PZ_CONTEUDO.includes(sub);
  pzTela(`<div class="pz">${pzHtmlBarra(emp)}${doPainel ? '<div class="pz-publicar-slot"></div>' : '<div id="pz-pagina"></div>'}</div>`);
  // No celular as abas rolam para o lado: a aberta precisa aparecer
  const aba = document.querySelector('.pz-sub .on');
  if (aba) aba.parentElement.scrollLeft = aba.offsetLeft - (aba.parentElement.clientWidth - aba.offsetWidth) / 2;
  const tok = ++PZ.token;
  pzSeletorConta(emp, tok);
  if (doPainel) pzMostrarConteudo(sub);
  else pzDesenharEmpresa(emp.id, tok, sub);
}

// Menu das seções: o mesmo no computador (lateral) e no celular (embaixo).
function pzDesenharMenu() {
  const el = document.getElementById('menu');
  if (!el) return;
  const atual = pzMenuDe(pzSubAtual());
  el.innerHTML = PZ_MENU.map(([v, icone, nome]) =>
    `<button type="button" class="${atual === v ? 'on' : ''}"${atual === v ? ' aria-current="page"' : ''} onclick="pzSubir('${v}')">${ic(icone)}<span>${nome}</span></button>`).join('');
}

// Linha do título: seção, conta e as ações dela. Na Análise, as telas ficam em abas logo abaixo.
function pzHtmlBarra(emp) {
  const sub = pzSubAtual();
  const menu = PZ_MENU.find((m) => m[0] === pzMenuDe(sub));
  const topo = (dir, abaixo = '') => `<div class="pz-barra"><h1>${menu[2]}</h1><div id="pz-conta"></div><div class="pz-barra-dir">${dir}</div></div>${abaixo}`;
  if (menu[0] === 'publicar') return topo('<div class="pz-acoes-slot"></div>');
  if (menu[0] !== 'analise') return topo('');
  const nav = `<nav class="pz-sub" aria-label="Telas da análise">${PZ_SUBS.map(([v, t]) =>
    `<button type="button" class="${sub === v ? 'on' : ''}"${sub === v ? ' aria-current="page"' : ''} onclick="pzSubir('${v}')">${t}</button>`).join('')}</nav>`;
  if (!PZ_COM_PERIODO.includes(sub)) return topo('', nav);
  const seg = [['7', '7 dias'], ['30', '30 dias'], ['90', '90 dias'], ['custom', 'Outro']]
    .map(([v, t]) => `<button type="button" class="${PZ.periodo.tipo === v ? 'on' : ''}" onclick="pzPeriodoSet('${v}')" aria-pressed="${PZ.periodo.tipo === v}">${t}</button>`).join('');
  const datas = PZ.periodo.tipo === 'custom'
    ? `<input type="date" class="pz-campo" id="pz-ini" value="${pzEsc(PZ.periodo.ini)}" aria-label="Data inicial">
       <input type="date" class="pz-campo" id="pz-fim" value="${pzEsc(PZ.periodo.fim)}" aria-label="Data final">
       <button type="button" class="pz-btn primario" onclick="pzAplicarPeriodo()">Aplicar</button>`
    : '';
  return topo(`${datas}<div class="pz-seg" role="group" aria-label="Período da análise">${seg}</div>`, nav);
}

function pzPeriodoSet(tipo) {
  if (tipo === 'custom') {
    const fim = PZ.periodo.fim || todayBR();
    const ini = PZ.periodo.ini || AnaliseDemo.addDays(todayBR(), -29);
    PZ.periodo = { tipo: 'custom', ini, fim };
  } else {
    PZ.periodo = { tipo, ini: '', fim: '' };
  }
  pzRender();
}

function pzAplicarPeriodo() {
  const ini = document.getElementById('pz-ini').value;
  const fim = document.getElementById('pz-fim').value;
  const hoje = todayBR();
  if (!ini || !fim) { pzToast('Escolha as duas datas.', true); return; }
  if (ini > fim) { pzToast('A data inicial é depois da final.', true); return; }
  if (fim > hoje) { pzToast('A data final não pode ser no futuro.', true); return; }
  PZ.periodo = { tipo: 'custom', ini, fim };
  pzRender();
}

// Troca de seção ou de tela da análise. Os destinos antigos (botões das telas) são convertidos.
function pzSubir(sub) {
  const destino = PZ_ALIAS_SUB[sub] || sub;
  if (destino === 'analise') PZ.secao = PZ.analise;
  else PZ.secao = destino;
  if (PZ_SUBS.some((s) => s[0] === PZ.secao)) PZ.analise = PZ.secao;
  pzGuardarLugar();
  pzRender();
  window.scrollTo?.(0, 0);
}

// Abre uma seção de uma empresa (usado pelos atalhos do painel: ir para um post, calendário...)
function pzAbrir(empresa, sub) {
  PZ.secao = sub;
  if (empresa === PZ.empresa) { pzGuardarLugar(); pzRender(); } else go(empresa);
}
const pzIr = (destino) => pzSubir(destino);

function pzDesenharEmpresa(id, tok, sub) {
  const el = document.getElementById('pz-pagina');
  if (!el) return;
  el.innerHTML = '<div class="pz-skel" style="min-height:220px"></div>';
  Promise.resolve()
    .then(() => pzPaginaEmpresa(el, id, sub, tok))
    .catch((e) => {
      console.error('análise:', e);
      el.innerHTML = pzAviso('erro', 'Algo não carregou', 'Tente de novo. Se continuar, recarregue a página.');
    });
}

// Gráficos: cada chamada destrói o anterior com o mesmo id.
function pzGrafico(id, cfg) {
  const el = document.getElementById(id);
  if (!el) return;
  if (typeof Chart === 'undefined') {
    el.parentElement.innerHTML = pzAviso('info', 'Gráfico indisponível', 'A biblioteca de gráficos não carregou. Recarregue a página.');
    return;
  }
  if (PZ.charts[id]) PZ.charts[id].destroy();
  PZ.charts[id] = new Chart(el, cfg);
}
function pzDestruirGraficos() {
  Object.values(PZ.charts).forEach((c) => { try { c.destroy(); } catch (e) { /* já destruído */ } });
  PZ.charts = {};
}

// Opções padrão dos gráficos: claros e sem poluição.
function pzOpcoes(extra = {}) {
  const base = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#14161C', titleColor: '#fff', bodyColor: '#E2E4EA', padding: 12, cornerRadius: 10, displayColors: false,
        callbacks: { label: (c) => ' ' + Number(c.parsed.y ?? c.parsed.x).toLocaleString('pt-BR') + (extra.sufixo || '') }
      }
    },
    scales: {
      x: { grid: { display: false }, border: { color: '#C9CDD6' }, ticks: { color: '#636977', maxTicksLimit: 8, autoSkip: true, maxRotation: 0 } },
      y: { beginAtZero: extra.zero !== false, grid: { color: '#ECEEF2' }, border: { display: false }, ticks: { color: '#636977', maxTicksLimit: 6, callback: (v) => Number(v).toLocaleString('pt-BR') } }
    }
  };
  if (extra.horizontal) base.indexAxis = 'y';
  return base;
}

// ── Telas de entrada (dentro do painel da empresa) ───────────────────────────
function pzHtmlLogin() {
  return `<div class="pz"><div class="pz-login"><div class="pz-login-card">
      <div class="pz-login-logo" aria-hidden="true">P</div>
      <h1>Entre no painel</h1>
      <p>Programe os posts e acompanhe os resultados das suas empresas.</p>
      <div id="pz-entrar"></div>
    </div></div></div>`;
}

function pzHtmlSemOrg() {
  return `<div class="pz"><div class="pz-login"><div class="pz-login-card">
      <div class="pz-login-logo" aria-hidden="true">P</div>
      <h1>Crie a organização</h1>
      <p>Uma organização reúne as empresas e as contas. Você pode convidar quem precisar depois.</p>
      <form class="pz-form" onsubmit="pzCriarOrg(event)">
        <label class="pz-rotulo">Nome da organização
          <input class="pz-campo" type="text" id="pz-org-nome" required minlength="2" maxlength="120" placeholder="Ex.: Minhas empresas">
        </label>
        <button class="pz-btn primario" type="submit">Criar organização</button>
      </form>
      <div class="pz-login-nota"><button type="button" class="pz-btn sm" onclick="pzSair()">Sair</button></div>
    </div></div></div>`;
}

// ── Pontes com o painel (index.html chama estas funções) ─────────────────────
function anRender() { pzRender(); }
function anContaIniciar() { return pzIniciar(); }

// Volta da Meta (?analise=conectada|erro) ou do link de e-mail (?analise=1): abre as Configurações da Academia.
(function pzRetorno() {
  const p = new URLSearchParams(location.search);
  if (!p.has('analise')) return;
  const ERROS = {
    recusado: 'Você cancelou a autorização na Meta. Nada foi conectado.',
    estado: 'O link de conexão expirou ou é inválido. Tente de novo.',
    sem_permissao: 'Só owner ou admin podem conectar contas nesta organização.',
    sem_codigo: 'A Meta não devolveu a autorização. Tente de novo.',
    meta: 'A Meta não concluiu a conexão. Tente de novo em instantes.',
    tipo_conta: 'Essa conta do Instagram não é profissional. Mude para conta Business ou de Criador de conteúdo e tente de novo.',
    instagram: 'O Instagram não concluiu a conexão. Tente de novo em instantes.'
  };
  const finalizar = () => {
    PZ.secao = 'contas';
    if (typeof go === 'function') go('academia');
    if (p.get('analise') === 'conectada' && p.get('tipo') === 'ig') {
      pzToast('Conta do Instagram conectada pelo login direto.');
    } else if (p.get('analise') === 'conectada') {
      pzToast(`Conexão concluída: ${p.get('paginas') || 0} página(s) do Facebook e ${p.get('contas_ig') || 0} conta(s) de Instagram.`);
    } else if (p.get('analise') === 'erro') {
      pzToast(ERROS[p.get('motivo')] || 'Não foi possível concluir a conexão.', true);
    }
    // Só o ?analise sai da barra: o #fragmento com a sessão do e-mail precisa ficar para o Supabase ler.
    history.replaceState(null, '', location.pathname + location.hash);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', finalizar);
  else finalizar();
})();

// Abertura da página: volta à empresa e à seção em que a pessoa estava nesta aba do navegador; senão, Publicar.
(function pzAbertura() {
  let lugar = {};
  try { lugar = JSON.parse(sessionStorage.getItem('pz_lugar') || '{}') || {}; } catch (e) { /* começa do início */ }
  const secoes = PZ_MENU.map((m) => m[0]).concat(PZ_SUBS.map((s) => s[0])).filter((s) => s !== 'analise');
  if (secoes.includes(lugar.secao)) PZ.secao = lugar.secao;
  if (PZ_SUBS.some((s) => s[0] === PZ.secao)) PZ.analise = PZ.secao;
  go(PZ_EMPRESAS.some((e) => e.id === lugar.empresa) ? lugar.empresa : 'academia');
})();
