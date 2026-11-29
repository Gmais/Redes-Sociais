// Ranking do mês (GymPulse) em Stories 1080x1920 para a Academia: capa + ranking geral +
// um Story por nível (Beginner, Amateur, Elite, Professional). Cada lista: top 10 com
// avatar, nome e pontos. Nível sem aluno no mês não gera Story.
//
// Variante clara/escura alternada por mês (ímpar = clara, par = escura) para não repetir.
// Arte de fundo própria: se existir assets/ranking-mensal/<tela>-<variante>.png
// (tela = capa | ranking), ela vira o fundo e o sistema escreve os dados por cima.
// Sem o arquivo, usa o fundo desenhado aqui (provisório, nas cores da Planeta).
//
// Ranking da SEMANA (kind 'weekly', sábados): as mesmas telas, sobre uma foto da academia
// (assets/ranking-semanal/fundo-1..4.png, em rodízio semana a semana) com um painel escuro
// translúcido por cima para os nomes ficarem legíveis.
//
// Mesmo motor do ranking diário (lib/ranking-card.js): satori + resvg, fonte Inter.

const fs = require('fs');
const path = require('path');
const { loadFonts, loadEmoji, loadAvatar, toHex } = require('./ranking-card');

const W = 1080;
const H = 1920;
// Área que o Instagram cobre no Story (barra de progresso/perfil no topo, resposta na base)
const SAFE_TOP = 230;
const SAFE_BOTTOM = 230;

const VARIANTES = {
  claro: {
    bg: '#ffffff', bgFim: '#fff4ee', texto: '#1a1a1a', suave: '#6b7280',
    destaque: '#e63900', segunda: '#003f6b', linha: '#f4f4f5', linhaTop: '#fff1ea',
    pilulaTexto: '#ffffff', deco: 'rgba(230,57,0,0.10)', deco2: 'rgba(0,63,107,0.08)',
  },
  escuro: {
    bg: '#0b1d2b', bgFim: '#1a1a1a', texto: '#ffffff', suave: 'rgba(255,255,255,0.62)',
    destaque: '#ff5a1f', segunda: '#7fb6dd', linha: 'rgba(255,255,255,0.07)', linhaTop: 'rgba(255,90,31,0.16)',
    pilulaTexto: '#ffffff', deco: 'rgba(255,90,31,0.14)', deco2: 'rgba(127,182,221,0.10)',
  },
};

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const semanal = (data) => data && data.kind === 'weekly';

function variantePara(data) {
  if (semanal(data)) return 'escuro'; // texto claro sobre o painel escuro da foto
  if (data.variant && VARIANTES[data.variant]) return data.variant;
  return Number(String(data.month || '').slice(5, 7)) % 2 === 1 ? 'claro' : 'escuro';
}

// ── fotos do ranking semanal ───────────────────────────────────────────────
const FOTOS_SEMANA = 4;
const SEGUNDA_BASE = '2026-11-30'; // a semana de 30/11 usa a foto 1; as seguintes giram 2, 3, 4, 1...
const diaEpoca = (iso) => Math.floor(Date.parse(`${iso}T12:00:00Z`) / 86400000);
function fotoDaSemana(segunda) {
  const semanas = Math.floor((diaEpoca(segunda) - diaEpoca(SEGUNDA_BASE)) / 7);
  return (((semanas % FOTOS_SEMANA) + FOTOS_SEMANA) % FOTOS_SEMANA) + 1;
}
const fotoCache = new Map();
function fotoDeFundo(n) {
  if (fotoCache.has(n)) return fotoCache.get(n);
  let out = null;
  const arquivo = path.join(process.cwd(), 'assets', 'ranking-semanal', `fundo-${n}.png`);
  try {
    if (fs.existsSync(arquivo)) {
      const b = fs.readFileSync(arquivo);
      out = { uri: 'data:image/png;base64,' + b.toString('base64'), w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    }
  } catch (e) { /* sem foto: fundo desenhado */ }
  fotoCache.set(n, out);
  return out;
}

// "23 a 28 de novembro" ou, virando o mês, "30 de novembro a 5 de dezembro"
function rotuloSemana(data) {
  const [, m1, d1] = String(data.weekStart).split('-').map(Number);
  const [, m2, d2] = String(data.weekEnd).split('-').map(Number);
  return m1 === m2 ? `${d1} a ${d2} de ${MESES[m2 - 1]}` : `${d1} de ${MESES[m1 - 1]} a ${d2} de ${MESES[m2 - 1]}`;
}

// Textos que mudam entre mês e semana
function textos(data) {
  if (semanal(data)) {
    const s = rotuloSemana(data);
    return {
      palavra: 'SEMANAL', pilula: s, subtitulo: `Semana de ${s}`,
      frase: 'Quem mais pontuou na semana com o GymPulse. Parabéns a todos que treinaram! 🧡',
    };
  }
  return {
    palavra: 'MENSAL', pilula: mesAno(data), subtitulo: `Ranking de ${mesAno(data)}`,
    frase: 'Quem mais pontuou no mês com o GymPulse. Parabéns a todos que treinaram! 🧡',
  };
}

// ── elementos ──────────────────────────────────────────────────────────────
const el = (type, style, children) => ({
  type,
  props: { style: { display: 'flex', ...style }, ...(children === undefined ? {} : { children }) },
});
const txt = (style, str) => ({ type: 'div', props: { style: { display: 'flex', ...style }, children: String(str) } });
const pontos = (n) => Math.round(Number(n) || 0).toLocaleString('pt-BR');
// O cadastro do GymPulse costuma ter o nome em maiúsculas: "FRANCISCA" -> "Francisca", "ANA B." -> "Ana B."
// @ do Instagram cadastrado no GymPulse -> nome de usuário válido, ou null.
// Aceita "@fulano", "fulano", "instagram.com/fulano/"; recusa o que não for um usuário possível.
function usuarioInstagram(bruto) {
  let u = String(bruto || '').trim().toLowerCase();
  u = u.replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/[/?#].*$/, '').replace(/^@+/, '');
  return /^[a-z0-9._]{1,30}$/.test(u) && !/^\.|\.$|\.\./.test(u) ? u : null;
}

// Marcações de uma tela de lista: cada aluno com @ válido, no meio da linha do nome
// (x e y de 0 a 1, posição das linhas em telaLista: 1ª linha centrada em y=511, 114 px entre linhas).
function marcacoesDaLista(alunos) {
  const vistos = new Set();
  return alunos.slice(0, 10).map((a, i) => ({ username: usuarioInstagram(a.instagram), x: 0.42, y: Math.round(((511 + i * 114) / H) * 1000) / 1000 }))
    .filter((t) => t.username && !vistos.has(t.username) && vistos.add(t.username));
}

const nomeBonito = (s) => String(s || '').toLocaleLowerCase('pt-BR').replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('pt-BR'));
const mesAno = (data) => {
  const m = data.monthLabel || MESES[Number(String(data.month).slice(5, 7)) - 1] || '';
  return `${m.charAt(0).toUpperCase()}${m.slice(1)} ${data.year || String(data.month).slice(0, 4)}`;
};

// Arte de fundo do Gilson, se já existir
const fundoCache = new Map();
function arteDeFundo(tela, variante) {
  const chave = `${tela}-${variante}`;
  if (fundoCache.has(chave)) return fundoCache.get(chave);
  let uri = null;
  const arquivo = path.join(process.cwd(), 'assets', 'ranking-mensal', `${chave}.png`);
  try {
    if (fs.existsSync(arquivo)) uri = 'data:image/png;base64,' + fs.readFileSync(arquivo).toString('base64');
  } catch (e) { /* sem arte: fundo desenhado */ }
  fundoCache.set(chave, uri);
  return uri;
}

// Logos (preparados por scripts/preparar-logos-ranking.js): { uri, w, h } ou null
const logoCache = new Map();
function logo(nome) {
  if (logoCache.has(nome)) return logoCache.get(nome);
  let out = null;
  const arquivo = path.join(process.cwd(), 'assets', 'ranking-mensal', `${nome}.png`);
  try {
    if (fs.existsSync(arquivo)) {
      const b = fs.readFileSync(arquivo);
      out = { uri: 'data:image/png;base64,' + b.toString('base64'), w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    }
  } catch (e) { /* sem logo: segue sem */ }
  logoCache.set(nome, out);
  return out;
}

// Logo da academia com a largura pedida; sem o arquivo, o nome em texto
function logoAcademia(data, variante, v, largura) {
  const l = logo(`logo-academia-${variante}`);
  if (!l) return txt({ fontSize: 34, fontWeight: 700, color: v.segunda, letterSpacing: 6 }, String((data.tenant && data.tenant.name) || '').toUpperCase());
  const altura = Math.round((largura * l.h) / l.w);
  return { type: 'img', props: { src: l.uri, width: largura, height: altura, style: { width: largura, height: altura } } };
}

// Semana: foto da academia cobrindo o Story + painel escuro translúcido onde ficam os textos
function fundoSemanal(data, tela) {
  const foto = fotoDeFundo(Number(data.fundo) || fotoDaSemana(data.weekStart)); // data.fundo (1-4): forçar uma foto (prévia)
  const camadas = [];
  if (foto) {
    const escala = Math.max(W / foto.w, H / foto.h);
    const w = Math.round(foto.w * escala);
    const h = Math.round(foto.h * escala);
    camadas.push({ type: 'img', props: { src: foto.uri, width: w, height: h, style: { position: 'absolute', left: Math.round((W - w) / 2), top: Math.round((H - h) / 2), width: w, height: h } } });
  } else {
    camadas.push(el('div', { position: 'absolute', left: 0, top: 0, width: W, height: H, backgroundColor: VARIANTES.escuro.bg }));
  }
  camadas.push(el('div', {
    position: 'absolute', left: 40, right: 40, top: 160, bottom: 100, borderRadius: 48,
    backgroundColor: tela === 'capa' ? 'rgba(8,12,20,0.70)' : 'rgba(8,12,20,0.82)',
  }));
  return camadas;
}

function fundo(tela, variante, v, data) {
  if (semanal(data)) return fundoSemanal(data, tela);
  const arte = arteDeFundo(tela, variante);
  if (arte) {
    return [{ type: 'img', props: { src: arte, width: W, height: H, style: { position: 'absolute', left: 0, top: 0, width: W, height: H } } }];
  }
  return [
    el('div', { position: 'absolute', left: 0, top: 0, width: W, height: H, backgroundImage: `linear-gradient(170deg, ${v.bg} 0%, ${v.bgFim} 100%)` }),
    el('div', { position: 'absolute', top: -260, right: -260, width: 720, height: 720, borderRadius: 9999, backgroundColor: v.deco }),
    el('div', { position: 'absolute', bottom: -300, left: -240, width: 760, height: 760, borderRadius: 9999, backgroundColor: v.deco2 }),
  ];
}

function avatar(aluno, tamanho, v) {
  const a = aluno._avatar;
  const disco = { width: tamanho, height: tamanho, borderRadius: 9999, overflow: 'hidden', position: 'relative', alignItems: 'center', justifyContent: 'center' };
  if (a) {
    const escala = Math.max(tamanho / a.w, tamanho / a.h);
    const w = a.w * escala;
    const h = a.h * escala;
    return el('div', { ...disco, backgroundColor: v.linha }, {
      type: 'img',
      props: { src: a.uri, width: w, height: h, style: { position: 'absolute', left: (tamanho - w) / 2, top: (tamanho - h) / 2, width: w, height: h } },
    });
  }
  return el('div', { ...disco, backgroundColor: toHex(aluno.avatarColor) },
    txt({ fontSize: tamanho * 0.42, fontWeight: 700, color: '#ffffff' }, (aluno.name || '?').charAt(0).toUpperCase()));
}

// Rodapé: logo do GymPulse + "Pontuação medida pelo GymPulse"
function rodape(data, v) {
  const l = logo('logo-gympulse');
  const altura = 84;
  const marca = l
    ? { type: 'img', props: { src: l.uri, width: Math.round((altura * l.w) / l.h), height: altura, style: { width: Math.round((altura * l.w) / l.h), height: altura } } }
    : null;
  return el('div', { position: 'absolute', left: 0, right: 0, bottom: 140, justifyContent: 'center', alignItems: 'center' }, [
    marca,
    el('div', { flexDirection: 'column', marginLeft: marca ? 22 : 0 }, [
      txt({ fontSize: 24, color: v.suave, letterSpacing: 1 }, 'Pontuação medida pelo'),
      txt({ fontSize: 38, fontWeight: 700, color: v.texto, letterSpacing: 1 }, 'GymPulse'),
    ]),
  ]);
}

// ── telas ──────────────────────────────────────────────────────────────────
function telaCapa(data, variante) {
  const v = VARIANTES[variante];
  const t = textos(data);
  return el('div', { width: W, height: H, position: 'relative', flexDirection: 'column', fontFamily: 'Inter' }, [
    ...fundo('capa', variante, v, data),
    el('div', { position: 'absolute', left: 90, right: 90, top: SAFE_TOP + 110, flexDirection: 'column' }, [
      logoAcademia(data, variante, v, 680),
      txt({ fontSize: 190, fontWeight: 700, color: v.texto, lineHeight: 1, marginTop: 90, letterSpacing: -4 }, 'RANKING'),
      txt({ fontSize: t.palavra.length > 6 ? 168 : 190, fontWeight: 700, color: v.destaque, lineHeight: 1, letterSpacing: -4 }, t.palavra),
      el('div', { marginTop: 70 },
        txt({ fontSize: t.pilula.length > 22 ? 40 : 56, fontWeight: 700, color: v.pilulaTexto, backgroundColor: v.destaque, borderRadius: 9999, padding: '18px 48px' }, t.pilula)),
      txt({ fontSize: 46, color: v.suave, marginTop: 70, lineHeight: 1.3 }, t.frase),
    ]),
    el('div', { position: 'absolute', left: 90, bottom: SAFE_BOTTOM + 110 },
      txt({ fontSize: 38, fontWeight: 700, color: v.texto }, 'Toque para ver o ranking ›')),
    rodape(data, v),
  ]);
}

function linhaAluno(aluno, pos, v) {
  const top3 = pos <= 3;
  const corPos = pos === 1 ? v.destaque : top3 ? v.segunda : v.suave;
  return el('div', {
    height: 102, alignItems: 'center', borderRadius: 26, padding: '0 34px', marginBottom: 12,
    backgroundColor: pos === 1 ? v.linhaTop : v.linha,
  }, [
    txt({ width: 92, fontSize: top3 ? 46 : 38, fontWeight: 700, color: corPos }, `${pos}º`),
    avatar(aluno, 76, v),
    txt({ flex: 1, marginLeft: 28, fontSize: 44, fontWeight: 700, color: v.texto, overflow: 'hidden' }, nomeBonito(aluno.name)),
    el('div', { alignItems: 'flex-end' }, [
      txt({ fontSize: 44, fontWeight: 700, color: top3 ? v.destaque : v.texto }, pontos(aluno.points)),
      txt({ fontSize: 26, color: v.suave, marginLeft: 10, marginBottom: 6 }, 'pts'),
    ]),
  ]);
}

// Último Story: convite para mais alunos se desafiarem e participarem do GymPulse.
// Só fatos do CONTEXTO.md (pontos pelos batimentos a cada aula; contato pela recepção/WhatsApp);
// sem preço, condição ou promessa. Tom da Academia: acolhedor, 🧡, sem emoji de fogo ou músculo.
function telaEncerramento(data, variante) {
  const v = VARIANTES[variante];
  const proximo = semanal(data) ? 'da próxima semana' : 'do próximo mês';
  return el('div', { width: W, height: H, position: 'relative', flexDirection: 'column', fontFamily: 'Inter' }, [
    ...fundo(semanal(data) ? 'ranking' : 'capa', variante, v, data), // semana: painel mais escuro (texto longo sobre a foto)
    el('div', { position: 'absolute', left: 90, right: 90, top: SAFE_TOP + 110, flexDirection: 'column' }, [
      logoAcademia(data, variante, v, 560),
      txt({ fontSize: 120, fontWeight: 700, color: v.texto, lineHeight: 1.02, marginTop: 90, letterSpacing: -3 }, 'Sua vez de'),
      txt({ fontSize: 120, fontWeight: 700, color: v.destaque, lineHeight: 1.02, letterSpacing: -3 }, 'entrar no ranking!'),
      txt({ fontSize: 46, color: v.suave, marginTop: 60, lineHeight: 1.35 },
        `No GymPulse, seu esforço é medido pelos batimentos e vira pontos a cada aula. Desafie-se, no seu ritmo, e apareça no ranking ${proximo}. 🧡`),
      el('div', { marginTop: 70, flexDirection: 'column' }, [
        txt({ fontSize: 40, fontWeight: 700, color: v.texto }, 'Quer participar?'),
        txt({ fontSize: 40, color: v.texto, marginTop: 10, lineHeight: 1.3 }, 'Fale com a recepção ou chame no WhatsApp'),
        el('div', { marginTop: 26 },
          txt({ fontSize: 50, fontWeight: 700, color: v.pilulaTexto, backgroundColor: v.destaque, borderRadius: 9999, padding: '18px 44px' }, '(42) 99922-2857')),
      ]),
    ]),
    rodape(data, v),
  ]);
}

function telaLista(data, variante, titulo, alunos) {
  const v = VARIANTES[variante];
  return el('div', { width: W, height: H, position: 'relative', flexDirection: 'column', fontFamily: 'Inter' }, [
    ...fundo('ranking', variante, v, data),
    el('div', { position: 'absolute', left: 70, right: 70, top: SAFE_TOP - 20, flexDirection: 'column' }, [
      logoAcademia(data, variante, v, 440),
      txt({ fontSize: 68, fontWeight: 700, color: v.texto, letterSpacing: -1, marginTop: 34 }, titulo),
      txt({ fontSize: 38, fontWeight: 700, color: v.destaque, marginTop: 4, marginBottom: 30 }, textos(data).subtitulo),
      el('div', { flexDirection: 'column' }, alunos.slice(0, 10).map((a, i) => linhaAluno(a, i + 1, v))),
    ]),
    rodape(data, v),
  ]);
}

// ── render ─────────────────────────────────────────────────────────────────
async function renderizar(arvore) {
  const satori = (await import('satori')).default;
  const { Resvg } = require('@resvg/resvg-js');
  const svg = await satori(arvore, {
    width: W,
    height: H,
    fonts: loadFonts(),
    loadAdditionalAsset: async (code, segment) => (code === 'emoji' ? loadEmoji(segment) : []),
  });
  return Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: W }, font: { loadSystemFonts: false } }).render().asPng());
}

// Telas na ordem dos Stories. Devolve [{ tela, png }].
async function renderRankingMensal(data) {
  const variante = variantePara(data);
  // Ordem dos Stories: capa, níveis (Beginner -> Professional), ranking geral por último, encerramento
  const listas = (data.levels || []).map((l) => ({ tela: l.id, titulo: `${l.icon ? l.icon + ' ' : ''}${l.label}`, alunos: l.students || [] }))
    .concat([{ tela: 'geral', titulo: '🏆 Ranking geral', alunos: data.overall || [] }])
    .filter((l) => l.alunos.length > 0)
    .map((l) => ({ ...l, alunos: l.alunos.slice(0, 10).map((a) => ({ ...a })) }));

  // Avatares carregados uma vez (o mesmo aluno aparece no geral e no nível)
  const todos = listas.flatMap((l) => l.alunos);
  await Promise.all(todos.map(async (a) => { a._avatar = await loadAvatar(a.avatarUrl); }));

  const telas = [{ tela: 'capa', png: await renderizar(telaCapa(data, variante)) }];
  for (const l of listas) telas.push({ tela: l.tela, png: await renderizar(telaLista(data, variante, l.titulo, l.alunos)), marcacoes: marcacoesDaLista(l.alunos) });
  telas.push({ tela: 'encerramento', png: await renderizar(telaEncerramento(data, variante)) });
  return { variante, telas };
}

// Valida o ranking do mês (kind 'monthly') e o da semana (kind 'weekly')
function validarMensal(body) {
  if (!body || body.version !== 1 || !['monthly', 'weekly'].includes(body.kind)) return 'kind monthly/weekly e version 1 obrigatorios';
  if (!/^[a-z0-9-]{6,80}$/.test(String(body.idempotencyKey || ''))) return 'idempotencyKey invalida';
  if (body.kind === 'monthly' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(body.month || ''))) return 'month invalido (YYYY-MM)';
  if (body.kind === 'weekly') {
    const data = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`));
    if (!data(body.weekStart) || new Date(`${body.weekStart}T12:00:00Z`).getUTCDay() !== 1) return 'weekStart deve ser uma segunda (YYYY-MM-DD)';
    if (!data(body.weekEnd) || body.weekEnd < body.weekStart) return 'weekEnd invalido';
  }
  if (!body.tenant || !body.tenant.name) return 'tenant.name obrigatorio';
  if (!Array.isArray(body.overall) || body.overall.length < 3) return 'overall precisa ter ao menos 3 alunos';
  if (body.levels && !Array.isArray(body.levels)) return 'levels deve ser lista';
  const listas = [body.overall].concat((body.levels || []).map((l) => (l && l.students) || []));
  for (const lista of listas) {
    if (!Array.isArray(lista)) return 'lista de alunos invalida';
    for (const s of lista.slice(0, 10)) {
      if (!s || !s.name || !Number.isFinite(s.points)) return 'aluno invalido (name/points)';
    }
  }
  if (body.variant && !VARIANTES[body.variant]) return 'variant deve ser claro ou escuro';
  if (body.mode && !['publish', 'upload', 'render'].includes(body.mode)) return 'mode invalido';
  return null;
}

module.exports = { renderRankingMensal, validarMensal, variantePara, VARIANTES, nomeBonito, fotoDaSemana, rotuloSemana, usuarioInstagram, marcacoesDaLista };
