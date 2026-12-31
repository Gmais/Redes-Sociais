'use strict';
// Programação no servidor: cria a semana seguinte das programações e agenda na Zernio,
// mesmo com o painel fechado. Chamado todo dia pelo GitHub Actions (.github/workflows/programacao.yml),
// que bate em /api/analise?acao=programacao-cron, protegida por CRON_SECRET.
//
// Usa a mesma regra do painel (programacao.js) e grava no mesmo estado (painel_gilson_state).
// Cards, imagens e publicações entram pelo merge_panel_state (só o que mudou), como o navegador faz,
// para não apagar nada que o painel tenha gravado no meio do caminho.
// É idempotente: data já gerada não se repete, e card já enviado (ou com erro) não é enviado de novo.
// Exceção: a recusa de conteúdo repetido da Zernio é tentada de novo quando o igual anterior já saiu.

const { rest } = require('./meta-oauth');
const { configSupabase } = require('./supabase-server');
const Programacao = require('../programacao.js');
const { urlParaZernio, ehPermanente, imagemVenceu, MSG_VENCIDA } = require('./zernio/midia-permanente');

const ZERNIO_BASE = 'https://zernio.com/api/v1';

// Mesmos IDs e chaves do api/publish-zernio.js. Se trocar a conta lá, troque aqui também.
const CONTAS = {
  academia: { variavelConta: 'ZERNIO_ACCOUNT_ACADEMIA', padrao: '6ace80c0a737012bc49cb80c', variavelChave: 'ZERNIO_API_KEY' },
  sorveteria: { variavelConta: 'ZERNIO_ACCOUNT_SORVETERIA', padrao: '6a3916335f7d1751ab4afbe3', variavelChave: 'ZERNIO_API_KEY' },
  gympulse: { variavelConta: 'ZERNIO_ACCOUNT_GYMPULSE', padrao: '6a3920625f7d1751ab4b6fdc', variavelChave: 'ZERNIO_API_KEY_GYMPULSE' }
};

// Prefixo do ID do card -> empresa (mesmo critério de applySavedEdits no index.html)
const EMPRESA_POR_PREFIXO = { ac: 'academia', so: 'sorveteria', gy: 'gympulse' };

// Mesmo texto de FORMAT_SPECS no index.html (usado em formatSpec)
const FORMAT_SPECS = {
  Story: { tipo: 'Story Instagram', dimensoes: '1080 × 1920px (9:16)' },
  Post: { tipo: 'Post Feed Instagram', dimensoes: '1080 × 1350px (4:5)' },
  Carrossel: { tipo: 'Carrossel', dimensoes: '1080 × 1350px (4:5)' },
  Reel: { tipo: 'Reel', dimensoes: '1080 × 1920px (9:16)' }
};

const EXT_VIDEO = /\.(mp4|mov|m4v|webm|avi|mpeg)(\?|#|$)/i;
const JANELA_DIAS = 7;
const MARGEM_MS = 60000; // não agenda horário a menos de 1 minuto
const ORCAMENTO_MS = 40000; // a rota da Vercel tem 60s; o que sobrar fica para a próxima execução
const PAUSA_MS = 1000;

// Dia de hoje em Brasília (AAAA-MM-DD)
function hojeBR(agora) {
  return new Date(agora).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

function formatSpec(fmt) {
  const s = FORMAT_SPECS[fmt] || FORMAT_SPECS.Post;
  return 'Tipo: ' + s.tipo + '\nDimensões: ' + s.dimensoes + '\nRegra 60-30-10: a definir\nTexto max: 20%.';
}

// Card no mesmo formato que o painel grava em edits_<id> (sem o id, que é a própria chave)
function cardDaProgramacao(regra, novo) {
  const v = novo.variante || {};
  const hora = String(regra.hora || '09:00').replace(':', 'h');
  return {
    date: novo.data,
    time: hora,
    format: regra.formato || 'Post',
    title: v.titulo || regra.nome,
    texto: v.texto || '',
    secoes: [
      { num: '01', cor: '#e63900', titulo: 'FORMATO E ESPECIFICAÇÕES', conteudo: formatSpec(regra.formato || 'Post') },
      { num: '02', cor: '#f5a623', titulo: 'INTENÇÃO DA POSTAGEM', conteudo: 'Programação: ' + regra.nome + '. Opção escolhida automaticamente.' },
      { num: '03', cor: '#4ade80', titulo: 'BRIEFING CRIATIVO DETALHADO', conteudo: 'A preencher' }
    ]
  };
}

// Imagem do card no mesmo formato de progCriarCard (link colado na programação)
function imagemDaProgramacao(link, iso) {
  return {
    status: 'ok', viewUrl: link, zernioUrl: link, zernioStatus: 'ok', zernioAt: iso,
    fileName: 'imagem-programada', isVideo: false, uploadedAt: iso
  };
}

// Conta e chave da empresa, com as mesmas variáveis do api/publish-zernio.js
function configDaEmpresa(empresa, env) {
  const c = CONTAS[empresa];
  if (!c) return null;
  return {
    accountId: env[c.variavelConta] || c.padrao,
    chave: env[c.variavelChave] || env.ZERNIO_API_KEY || ''
  };
}

// Agenda um post na Zernio no horário do card. Devolve o estado de publicação que o painel entende.
async function agendarNaZernio({ empresa, card, imagem, env, f, agora }) {
  const cfg = configDaEmpresa(empresa, env);
  const iso = new Date(agora).toISOString();
  const agendado = new Date(Programacao.dataHoraMs(card.date, card.time)).toISOString();
  const alvo = { platform: 'instagram', accountId: cfg.accountId };
  // Imagem permanente (Storage do painel): copia para a Zernio agora; o endereço da Zernio vale ~7 dias.
  let midia;
  try { midia = await urlParaZernio(imagem, cfg.chave, f); } catch (e) {
    return { status: 'error', errorMsg: String(e.message || e).slice(0, 300), failedAt: iso };
  }
  if (String(card.format || '').toLowerCase() === 'story') alvo.platformSpecificData = { contentType: 'story' };
  const resp = await f(`${ZERNIO_BASE}/posts`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.chave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      content: card.texto || '',
      mediaItems: [{ type: EXT_VIDEO.test(imagem) ? 'video' : 'image', url: midia }],
      platforms: [alvo],
      scheduledFor: agendado,
      timezone: 'America/Sao_Paulo'
    })
  });
  const dados = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const motivo = typeof dados.error === 'string' ? dados.error : JSON.stringify(dados.error || dados);
    return { status: 'error', errorMsg: ('Zernio recusou: ' + motivo).slice(0, 300), failedAt: iso };
  }
  const postId = (dados.post && dados.post._id) || dados._id || null;
  return { status: 'sent', postId, sentAt: iso, scheduledFor: agendado };
}

// Cancela um agendamento na Zernio (DELETE /posts/{id}). 404 = já não existe: dá no mesmo.
async function cancelarNaZernio({ empresa, postId, env, f }) {
  const cfg = configDaEmpresa(empresa, env);
  if (!cfg || !cfg.chave) return { ok: false, erro: 'sem chave da Zernio para ' + empresa };
  const resp = await f(`${ZERNIO_BASE}/posts/${postId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${cfg.chave}` }
  });
  if (resp.ok || resp.status === 404) return { ok: true };
  const dados = await resp.json().catch(() => ({}));
  return { ok: false, erro: typeof dados.error === 'string' ? dados.error : 'status ' + resp.status };
}

// Grava só o que mudou, pela mesma RPC que o navegador usa (união feita no banco).
async function gravarDelta(cfg, f, patches) {
  const limpo = {};
  Object.keys(patches).forEach((k) => {
    if (patches[k] && Object.keys(patches[k]).length) limpo[k] = patches[k];
  });
  if (!Object.keys(limpo).length) return;
  await rest(cfg, f, 'POST', 'rpc/merge_panel_state', { patches: limpo });
}

// Post atrasado ainda está parado na Zernio? Só segura com resposta clara: publicado, ou sem resposta, não mexe.
async function paradoNaZernio({ empresa, postId, env, f }) {
  const cfg = configDaEmpresa(empresa, env);
  const resp = await f(`${ZERNIO_BASE}/posts/${postId}`, { headers: { Authorization: `Bearer ${cfg.chave}` } });
  if (!resp.ok) return false;
  const dados = await resp.json();
  const ig = ((dados.post || dados).platforms || []).find((p) => p.platform === 'instagram');
  return !!ig && ig.status === 'pending';
}

async function gravarProgramacao(cfg, f, programacao, iso) {
  await rest(cfg, f, 'POST', 'painel_gilson_state', [{ key: 'programacao', value: programacao, updated_at: iso }],
    { Prefer: 'resolution=merge-duplicates,return=minimal' });
}

// Gera a semana seguinte de cada programação ativa e agenda na Zernio os cards de hoje e de amanhã.
async function gerarEAgendar({ env, f, agora, pausa = PAUSA_MS, orcamentoMs = ORCAMENTO_MS, relogio = Date.now }) {
  const inicio = relogio();
  const cfg = configSupabase(env);
  const linhas = await rest(cfg, f, 'GET',
    'painel_gilson_state?key=in.(programacao,edits,images,published,deleted)&select=key,value') || [];
  const mapa = {};
  linhas.forEach((l) => { mapa[l.key] = l.value; });
  const prog = mapa.programacao && Array.isArray(mapa.programacao.regras)
    ? mapa.programacao : { regras: [], feriadosExtras: [] };
  const edits = Object.assign({}, mapa.edits || {});
  const images = Object.assign({}, mapa.images || {});
  const published = Object.assign({}, mapa.published || {});
  const apagados = new Set(Array.isArray(mapa.deleted) ? mapa.deleted : []);
  const hoje = hojeBR(agora);
  const iso = new Date(agora).toISOString();
  const resumo = { criados: 0, agendados: 0, erros: 0, sem_dados: 0, sem_chave: 0, pendentes_proxima_execucao: 0, aguardando: 0, trocados: 0, empresa_errada: 0, cancelados: 0, programacao_excluida: 0 };

  // 0. Card apagado no painel com post ainda agendado na Zernio: cancela (apagar o card não cancelava).
  const futuro = (p) => Date.parse((p && p.scheduledFor) || '') > agora + MARGEM_MS;
  for (const id of apagados) {
    const p = published[id];
    if (!p || p.status !== 'sent' || !p.postId || !futuro(p)) continue;
    const empresa = id.startsWith('au_') ? id.split('_')[1] : EMPRESA_POR_PREFIXO[id.slice(0, 2)];
    if (!CONTAS[empresa]) continue;
    let c;
    try { c = await cancelarNaZernio({ empresa, postId: p.postId, env, f }); } catch (e) { c = { ok: false, erro: e.message }; }
    published[id] = c.ok
      ? { status: 'error', errorMsg: 'Cancelado: o card foi apagado no painel.', failedAt: iso }
      : Object.assign({}, p, { cancelErro: 'Card apagado, mas a Zernio não cancelou: ' + c.erro });
    await gravarDelta(cfg, f, { published: { [id]: published[id] } });
    if (c.ok) resumo.cancelados++; else resumo.erros++;
  }

  // 0b. Programação excluída: os posts dela que ainda não saíram são cancelados na Zernio e os cards,
  //     apagados (excluir a programação deixava os posts já criados saírem, ex.: "Blue Week" depois de
  //     acabar). Os já publicados ficam no histórico. Só roda com a programação lida do banco: sem ela,
  //     toda programação pareceria excluída.
  if (mapa.programacao && Array.isArray(mapa.programacao.regras)) {
    const existentes = new Set(prog.regras.map((r) => r && r.id));
    const orfaos = Object.keys(edits).filter((id) => {
      const dona = Programacao.regraDoCard(id);
      return dona && !existentes.has(dona) && !apagados.has(id) &&
        Programacao.cardAindaNaoSaiu(edits[id], published[id], agora + MARGEM_MS);
    });
    for (const id of orfaos) {
      const p = published[id];
      if (p && p.status === 'sent' && p.postId) {
        let c;
        try {
          c = await cancelarNaZernio({ empresa: EMPRESA_POR_PREFIXO[id.slice(0, 2)], postId: p.postId, env, f });
        } catch (e) { c = { ok: false, erro: e.message }; }
        if (!c.ok) {
          // Fica agendado; a próxima execução tenta de novo.
          published[id] = Object.assign({}, p, { cancelErro: 'Programação excluída, mas a Zernio não cancelou: ' + c.erro });
          await gravarDelta(cfg, f, { published: { [id]: published[id] } });
          resumo.erros++;
          continue;
        }
        resumo.cancelados++;
      }
      published[id] = { status: 'error', errorMsg: 'Cancelado: a programação deste post foi excluída.', failedAt: iso };
      apagados.add(id);
      await gravarDelta(cfg, f, { published: { [id]: published[id] }, deleted: [id] });
      resumo.programacao_excluida++;
    }
  }

  // 0c. Programação pausada, ou depois do último dia dela: segura na Zernio o que já estava agendado. O painel
  //     faz isso na hora; aqui é a segunda chance, quando ele não conseguiu. O card fica, e volta para a fila
  //     ao retomar ou ao adiar o último dia.
  for (const regra of prog.regras) {
    const empresa = regra && regra.empresa;
    if (!CONTAS[empresa]) continue;
    for (const id of Object.keys(published)) {
      if (Programacao.regraDoCard(id) !== regra.id || apagados.has(id)) continue;
      const tipo = Programacao.precisaSegurar(regra, edits[id], published[id], agora);
      if (!tipo) continue;
      const postId = published[id].postId;
      let c;
      try {
        if (tipo === 'atrasado' && !(await paradoNaZernio({ empresa, postId, env, f }))) continue;
        c = await cancelarNaZernio({ empresa, postId, env, f });
      } catch (e) { c = { ok: false, erro: e.message }; }
      published[id] = c.ok
        ? { status: 'pausado', pausadoEm: iso }
        : Object.assign({}, published[id], { cancelErro: 'Programação ' + (Programacao.encerradaEm(regra, (edits[id] || {}).date) ? 'encerrada' : 'pausada') + ', mas a Zernio não cancelou: ' + c.erro });
      await gravarDelta(cfg, f, { published: { [id]: published[id] } });
      if (c.ok) resumo.pausados = (resumo.pausados || 0) + 1; else resumo.erros++;
    }
  }

  // Card que ainda pode mudar de empresa: não publicado (ou com erro), ou agendado para depois de agora.
  const podeTrocar = (id) => {
    if (apagados.has(id)) return false;
    const p = published[id];
    return !p || p.status === 'error' || (p.status === 'sent' && Date.parse(p.scheduledFor || '') > agora + MARGEM_MS);
  };

  // 1. Semana seguinte: cria os cards que faltam. planejarRegra não repete data já gerada.
  const novosEdits = {};
  const novasImagens = {};
  const novosPublicados = {};
  const novosApagados = [];
  const regrasNovas = [];
  for (const regra of prog.regras) {
    // cardFalta: data marcada como gerada cujo card não chegou ao banco é recriada (o painel grava a
    // programação e o card em etapas separadas; se a segunda falha, a data ficava marcada sem card).
    // trocar: programação que mudou de empresa leva os cards futuros para a empresa nova.
    const plano = Programacao.planejarRegra(regra, hoje, JANELA_DIAS, prog.feriadosExtras || [],
      { cardFalta: (id) => !edits[id] && !apagados.has(id), trocar: podeTrocar });
    regrasNovas.push(plano.regra);
    for (const novo of plano.novos) {
      if (novo.substitui) {
        // Cancela o agendamento na conta da empresa antiga antes de criar o card na nova.
        const antigo = novo.substitui;
        const p = published[antigo];
        if (p && p.status === 'sent' && p.postId) {
          let c;
          try {
            c = await cancelarNaZernio({ empresa: EMPRESA_POR_PREFIXO[antigo.slice(0, 2)], postId: p.postId, env, f });
          } catch (e) { c = { ok: false, erro: e.message }; }
          if (!c.ok) {
            plano.regra.gerados[novo.data] = antigo; // tenta de novo na próxima execução
            published[antigo] = Object.assign({}, p, { cancelErro: 'Programação mudou de empresa, mas a Zernio não cancelou: ' + c.erro });
            novosPublicados[antigo] = published[antigo];
            resumo.erros++;
            continue;
          }
        }
        published[antigo] = { status: 'error', errorMsg: 'Cancelado: a programação "' + plano.regra.nome + '" agora é de ' + plano.regra.empresa + '. O post passou para o card ' + novo.cardId + '.', failedAt: iso };
        novosPublicados[antigo] = published[antigo];
        novosApagados.push(antigo);
        apagados.add(antigo);
        // Mantém o que já tinha sido editado no card antigo (texto, imagem).
        novosEdits[novo.cardId] = edits[antigo] ? Object.assign({}, edits[antigo]) : cardDaProgramacao(plano.regra, novo);
        if (images[antigo]) novasImagens[novo.cardId] = Object.assign({}, images[antigo]);
        else if (novo.variante && novo.variante.imagem) novasImagens[novo.cardId] = imagemDaProgramacao(novo.variante.imagem, iso);
        resumo.trocados++;
        continue;
      }
      // Não sobrescreve card que já existe (pode ter sido editado no painel) nem o que a pessoa apagou.
      if (edits[novo.cardId] || apagados.has(novo.cardId)) continue;
      novosEdits[novo.cardId] = cardDaProgramacao(plano.regra, novo);
      if (novo.variante && novo.variante.imagem) novasImagens[novo.cardId] = imagemDaProgramacao(novo.variante.imagem, iso);
      resumo.criados++;
    }
  }
  // Cards antes da programação: se cair no meio, a próxima execução tenta de novo sem perder card.
  await gravarDelta(cfg, f, { edits: novosEdits, images: novasImagens, published: novosPublicados, deleted: novosApagados });
  if (resumo.criados > 0 || resumo.trocados > 0) await gravarProgramacao(cfg, f, Object.assign({}, prog, { regras: regrasNovas }), iso);
  Object.assign(edits, novosEdits);
  Object.assign(images, novasImagens);

  // 2. Agenda na Zernio os cards pendentes. Não só os de agora: também os que ficaram sem imagem
  //    ou que a execução anterior não terminou.
  const regraPorId = {};
  regrasNovas.forEach((r) => { regraPorId[r.id] = r; });
  // Card com recusa de repetido da Zernio, ou com erro e imagem trocada depois, volta a ser candidato
  // (programacao.js, tentarDeNovo).
  const candidatos = Object.keys(edits).filter((id) =>
    id.includes('_prog_') && !apagados.has(id) && (!published[id] || Programacao.tentarDeNovo(published[id])));
  const quando = (id) => Programacao.dataHoraMs(edits[id].date, edits[id].time) || 0;
  candidatos.sort((a, b) => quando(a) - quando(b)); // a ocorrência mais cedo agenda primeiro
  // Conteúdo que a Zernio ainda considera em uso: agendado ou publicado há menos de 24h.
  const assinatura = (id) => Programacao.assinaturaConteudo((images[id] || {}).zernioUrl, edits[id].texto);
  const ocupadas = new Set(Object.keys(published)
    .filter((id) => id.includes('_prog_') && edits[id] && Programacao.conteudoEmUso(published[id], agora))
    .map(assinatura));
  for (const id of candidatos) {
    const card = edits[id];
    if (!(Programacao.dataHoraMs(card.date, card.time) > agora + MARGEM_MS)) continue;
    // Só agenda hoje e amanhã. Cards de datas mais distantes ficam editáveis até o dia anterior.
    if (card.date > hojeBR(agora + 24 * 3600000)) { resumo.aguardando++; continue; }
    const empresa = EMPRESA_POR_PREFIXO[id.slice(0, 2)];
    if (!empresa) continue;
    // Trava: card de uma empresa diferente da que a programação tem hoje nunca é agendado.
    const regraDoCard = regraPorId[Programacao.regraDoCard(id)];
    // Card de programação que não existe mais (ou que não foi lida do banco) nunca é agendado.
    if (!regraDoCard) continue;
    if (!Programacao.cardDaEmpresa(id, regraDoCard.empresa)) { resumo.empresa_errada++; continue; }
    if (Programacao.naoSaiEm(regraDoCard, card.date)) continue;
    const img = images[id];
    // Texto é opcional: Story não mostra legenda, e a programação pede só a imagem.
    if (!img || img.status !== 'ok' || !img.zernioUrl) {
      resumo.sem_dados++;
      continue;
    }
    if (!configDaEmpresa(empresa, env).chave) { resumo.sem_chave++; continue; }
    if (ocupadas.has(assinatura(id))) {
      // Igual a um post ainda agendado ou publicado há menos de 24h: a Zernio recusaria. Fica para depois.
      resumo.aguardando++;
      if (published[id] && published[id].errorMsg !== Programacao.AVISO_REPETIDO) {
        published[id] = Object.assign({}, published[id], { errorMsg: Programacao.AVISO_REPETIDO });
        await gravarDelta(cfg, f, { published: { [id]: published[id] } });
      }
      continue;
    }
    if (relogio() - inicio > orcamentoMs) { resumo.pendentes_proxima_execucao++; continue; }

    // Imagem temporária da Zernio que já foi apagada (a opção nunca foi para o Storage permanente): a Zernio
    // aceitaria o agendamento e só falharia na hora de postar ("Some media files failed to upload"). Antes
    // de agendar, troca pela imagem de outra opção da mesma programação que ainda funciona; sem nenhuma,
    // marca o erro com o motivo claro (o card volta para a fila quando a imagem da opção é trocada).
    if (await imagemVenceu(img.zernioUrl, f)) {
      const alt = (regraDoCard.variantes || []).find((v) => v.imagem && v.imagem !== img.zernioUrl && ehPermanente(v.imagem)
        && !ocupadas.has(Programacao.assinaturaConteudo(v.imagem, card.texto)));
      if (!alt) {
        published[id] = { status: 'error', errorMsg: MSG_VENCIDA, failedAt: iso };
        await gravarDelta(cfg, f, { published: { [id]: published[id] } });
        resumo.erros++;
        resumo.imagem_vencida = (resumo.imagem_vencida || 0) + 1;
        continue;
      }
      images[id] = imagemDaProgramacao(alt.imagem, iso);
      await gravarDelta(cfg, f, { images: { [id]: images[id] } });
      resumo.imagem_trocada = (resumo.imagem_trocada || 0) + 1;
    }

    // Marca antes de chamar a Zernio: se a função cair no meio, a próxima execução não agenda de novo.
    published[id] = { status: 'publishing', startedAt: new Date(relogio()).toISOString() };
    await gravarDelta(cfg, f, { published: { [id]: published[id] } });
    let pub;
    try {
      pub = await agendarNaZernio({ empresa, card, imagem: images[id].zernioUrl, env, f, agora: relogio() });
    } catch (e) {
      pub = { status: 'error', errorMsg: 'Falha de conexão com a Zernio: ' + e.message, failedAt: new Date(relogio()).toISOString() };
    }
    published[id] = pub;
    await gravarDelta(cfg, f, { published: { [id]: pub } });
    if (pub.status === 'sent') { resumo.agendados++; ocupadas.add(assinatura(id)); } else resumo.erros++;
    if (pausa) await new Promise((r) => setTimeout(r, pausa));
  }
  return resumo;
}

module.exports = { gerarEAgendar, hojeBR, formatSpec, cardDaProgramacao, imagemDaProgramacao, agendarNaZernio, JANELA_DIAS };
