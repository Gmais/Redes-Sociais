// Programação de postagens que se repetem (ex.: "Promoção" toda segunda).
// Lógica pura: feriados, datas e a ordem das opções. Sem rede e sem DOM.
// Usado pelo painel (index.html) e pelos testes (test/programacao.test.js).
//
// Regra das opções: a 1ª postagem usa a 1ª opção, a 2ª usa a 2ª, e assim por diante,
// voltando para a 1ª depois da última. Com 1 opção, sempre a mesma; com 2, alterna;
// com 3, segue o ciclo 1-2-3-1-2-3, uma por semana.
(function (raiz) {
  'use strict';

  // Recusa por conta desconectada: no navegador, conexoes.js já carregou antes; no servidor e nos testes, entra aqui.
  const Conexoes = raiz.Conexoes || require('./conexoes.js');

  // Prefixos dos IDs de card, lidos pela restauração do painel (ac = Academia, so = Sorveteria, gy = GympulsePro)
  const PREFIXO = { academia: 'ac', sorveteria: 'so', gympulse: 'gy' };

  const pad = (n) => String(n).padStart(2, '0');
  const iso = (ano, mes, dia) => `${ano}-${pad(mes)}-${pad(dia)}`;

  // Data ISO deslocada em dias (usa UTC para não depender do fuso da máquina)
  function deslocar(dataIso, dias) {
    const [a, m, d] = dataIso.split('-').map(Number);
    const x = new Date(Date.UTC(a, m - 1, d + dias));
    return iso(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate());
  }

  // Dia da semana: 0 = domingo ... 6 = sábado
  function diaSemana(dataIso) {
    const [a, m, d] = dataIso.split('-').map(Number);
    return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  }

  // Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano)
  function pascoa(ano) {
    const a = ano % 19;
    const b = Math.floor(ano / 100);
    const c = ano % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (((32 + 2 * e + 2 * i - h - k) % 7) + 7) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mes = Math.floor((h + l - 7 * m + 114) / 31);
    const dia = ((h + l - 7 * m + 114) % 31) + 1;
    return { mes, dia };
  }

  // Feriados nacionais e pontos facultativos do ano (lista fixa + datas que mudam com a Páscoa)
  function feriadosNacionais(ano) {
    const fixos = [
      [1, 1, 'Confraternização universal'], [4, 21, 'Tiradentes'], [5, 1, 'Dia do trabalho'],
      [9, 7, 'Independência'], [10, 12, 'Nossa Senhora Aparecida'], [11, 2, 'Finados'],
      [11, 15, 'Proclamação da República'], [11, 20, 'Consciência Negra'], [12, 25, 'Natal']
    ].map(([m, d, nome]) => ({ data: iso(ano, m, d), nome }));
    const p = pascoa(ano);
    const pascoaIso = iso(ano, p.mes, p.dia);
    const moveis = [
      [-48, 'Carnaval (segunda, ponto facultativo)'],
      [-47, 'Carnaval (terça, ponto facultativo)'],
      [-2, 'Sexta-feira Santa'],
      [60, 'Corpus Christi (ponto facultativo)']
    ].map(([delta, nome]) => ({ data: deslocar(pascoaIso, delta), nome }));
    return fixos.concat(moveis);
  }

  // Nome do feriado (ou do dia extra informado) se a data for um dia a pular; senão null
  function ehFeriado(dataIso, extras) {
    const ano = Number(dataIso.slice(0, 4));
    const nacional = feriadosNacionais(ano).find((f) => f.data === dataIso);
    if (nacional) return nacional.nome;
    if (Array.isArray(extras) && extras.includes(dataIso)) return 'Dia sem postagem (informado por você)';
    return null;
  }

  // Dias seguidos a partir de hoje, incluindo hoje
  function proximasDatas(hojeIso, dias) {
    const out = [];
    for (let i = 0; i < dias; i++) out.push(deslocar(hojeIso, i));
    return out;
  }

  // Só as opções com imagem, quando existe pelo menos uma; senão a lista inteira (o card aparece no painel
  // sem imagem, com aviso, para a pessoa completar).
  function comImagemSeHouver(variantes) {
    const lista = Array.isArray(variantes) ? variantes : [];
    const com = lista.filter((v) => v && String(v.imagem || '').trim());
    return com.length ? com : lista;
  }

  // Opção da vez: a ordem se repete. Sem opções, nada.
  function escolherPelaOrdem(variantes, indice) {
    const lista = Array.isArray(variantes) ? variantes : [];
    if (!lista.length) return null;
    return lista[indice % lista.length];
  }

  // Programação pausada nesta data? Pausa sem data de volta (ativa: false) vale sempre. Com "pausadaAte"
  // (o dia em que ela volta), vale até a véspera: a programação volta sozinha, sem ninguém religar.
  function pausadaEm(regra, dataIso) {
    if (!regra) return false;
    if (regra.ativa === false) return true;
    return !!regra.pausadaAte && String(dataIso || '') < regra.pausadaAte;
  }

  // Programação com último dia ("fim", ex.: promoção que vale até 31/12): depois dele, nada dela sai.
  // Sem "fim", repete para sempre (foi assim que a promoção de dezembro ganhou posts em janeiro).
  function encerradaEm(regra, dataIso) {
    return !!(regra && regra.fim) && String(dataIso || '') > regra.fim;
  }

  // Pausada ou encerrada nesta data: não cria, não agenda e segura o que já estava agendado.
  function naoSaiEm(regra, dataIso) {
    return pausadaEm(regra, dataIso) || encerradaEm(regra, dataIso);
  }

  // O que a pausa (ou o último dia) precisa segurar na Zernio. Pausar só impedia criar post novo, e o que já estava agendado saía.
  // 'agendado': ainda vai sair. 'atrasado': passou da hora sem confirmação; com a conta desconectada, a Zernio
  // guarda o post por 7 dias e solta sozinha quando ela volta (quem chama confere antes se ele já saiu).
  const RETIDO_MS = 7 * 24 * 3600000;
  function precisaSegurar(regra, card, pub, agoraMs) {
    if (!card || !pub || !pub.postId || !naoSaiEm(regra, card.date)) return '';
    const hora = Date.parse(pub.scheduledFor || '');
    if (!hora) return '';
    if (hora > agoraMs) return pub.status === 'sent' ? 'agendado' : '';
    const semConfirmar = pub.status === 'sent' || (pub.status === 'error' && pub.timedOut === true);
    return semConfirmar && hora > agoraMs - RETIDO_MS ? 'atrasado' : '';
  }

  // Quais posts criar para uma regra nas próximas datas. Não repete data já gerada.
  // O contador "proximo" guarda a posição da próxima opção, e continua de uma geração para a outra.
  // Devolve a regra atualizada (gerados e proximo) e a lista de posts novos.
  // O card pertence à empresa pelo prefixo do ID (ac_prog_..., so_prog_..., gy_prog_...)
  function cardDaEmpresa(cardId, empresa) {
    return !!PREFIXO[empresa] && String(cardId || '').startsWith(PREFIXO[empresa] + '_prog_');
  }

  // ID da programação dona do card (so_prog_<programação>_<AAAAMMDD>); null se não é card de programação.
  function regraDoCard(cardId) {
    const m = String(cardId || '').match(/^[a-z]{2}_prog_([^_]+)_/i);
    return m ? m[1] : null;
  }

  // O post deste card ainda não saiu? (vale para apagar os posts futuros de uma programação excluída)
  // Publicado ou saindo agora: já saiu, fica no histórico. Agendado: vale o horário da Zernio.
  // Sem envio ou com erro: vale o dia e a hora do card.
  function cardAindaNaoSaiu(card, pub, agoraMs) {
    if (pub && (pub.status === 'ok' || pub.status === 'publishing')) return false;
    if (pub && pub.status === 'sent') return Date.parse(pub.scheduledFor || '') > agoraMs;
    return !!card && dataHoraMs(card.date, card.time) > agoraMs;
  }

  // Opções, só o servidor usa (ele lê o banco inteiro; o navegador pode ainda não ter sincronizado):
  // cardFalta(cardId): data marcada em "gerados" cujo card não existe (não chegou ao banco) é recriada
  //   com a mesma opção do rodízio, sem avançar o contador.
  // trocar(cardId, data): card de uma data que ficou com o prefixo de outra empresa (a programação mudou
  //   de empresa depois de criar o card) ganha um ID novo da empresa atual. Devolve { substitui: antigo }.
  function planejarRegra(regra, hojeIso, dias, extras, opcoes) {
    const cardFalta = opcoes && typeof opcoes.cardFalta === 'function' ? opcoes.cardFalta : null;
    const trocar = opcoes && typeof opcoes.trocar === 'function' ? opcoes.trocar : null;
    const r = Object.assign({}, regra, {
      gerados: Object.assign({}, regra.gerados || {}),
      proximo: Number(regra.proximo) || 0,
      contadores: Object.assign({}, regra.contadores || {})
    });
    const novos = [];
    if (!r.ativa || !Array.isArray(r.variantes) || !r.variantes.length) return { regra: r, novos };
    const prefixo = PREFIXO[r.empresa];
    if (!prefixo) return { regra: r, novos };
    for (const data of proximasDatas(hojeIso, dias)) {
      if (!(r.dias || []).includes(diaSemana(data))) continue;
      if (r.inicio && data < r.inicio) continue; // só gera a partir da data de início, se houver
      if (naoSaiEm(r, data)) continue;
      // Opção fixada no dia da semana tem prioridade nesse dia. Sem fixa, entra o rodízio das livres.
      const dia = diaSemana(data);
      const fixadas = r.variantes.filter((v) => v.dia === dia);
      const livres = r.variantes.filter((v) => v.dia == null);
      // Opção sem imagem nunca sai (a Zernio exige mídia): entra no rodízio só se nenhuma tiver imagem.
      const candidatas = comImagemSeHouver(fixadas.length ? fixadas : livres);
      if (r.gerados[data]) {
        const atual = r.gerados[data];
        const daEmpresa = cardDaEmpresa(atual, r.empresa);
        const recriar = !!cardFalta && daEmpresa && cardFalta(atual);
        // Card criado quando a programação era de outra empresa: passa para a empresa atual
        const trocarEmpresa = !daEmpresa && !!trocar && trocar(atual, data);
        if (!candidatas.length || !(recriar || trocarEmpresa)) continue;
        // Posição que esta data teve no rodízio: o contador menos as datas do mesmo rodízio geradas depois dela.
        const mesmoRodizio = (d) => {
          const fixas = r.variantes.some((v) => v.dia === diaSemana(d));
          return fixadas.length ? diaSemana(d) === dia : !fixas;
        };
        const depois = Object.keys(r.gerados).filter((d) => d > data && mesmoRodizio(d)).length;
        const contador = fixadas.length ? (r.contadores[dia] || 0) : r.proximo;
        const variante = escolherPelaOrdem(candidatas, Math.max(0, contador - 1 - depois));
        if (recriar) {
          novos.push({ data, variante, cardId: atual, recriado: true });
        } else {
          const cardId = `${prefixo}_prog_${r.id}_${data.replace(/-/g, '')}`;
          r.gerados[data] = cardId;
          novos.push({ data, variante, cardId, substitui: atual });
        }
        continue;
      }
      if (r.pularFeriados && ehFeriado(data, extras)) continue;
      if (!candidatas.length) continue;
      let n;
      if (fixadas.length) {
        n = r.contadores[dia] || 0;
        r.contadores[dia] = n + 1;
      } else {
        n = r.proximo;
        r.proximo += 1;
      }
      const variante = escolherPelaOrdem(candidatas, n);
      const cardId = `${prefixo}_prog_${r.id}_${data.replace(/-/g, '')}`;
      r.gerados[data] = cardId;
      novos.push({ data, variante, cardId });
    }
    return { regra: r, novos };
  }

  // Horário de Brasília em milissegundos (sem horário de verão desde 2019). Aceita "10h00" e "10:00".
  function dataHoraMs(dataIso, hora) {
    const m = String(hora || '').match(/^(\d{1,2})[h:](\d{2})$/i);
    if (!m || !/^\d{4}-\d{2}-\d{2}$/.test(String(dataIso || ''))) return NaN;
    return Date.parse(`${dataIso}T${pad(Number(m[1]))}:${m[2]}:00-03:00`);
  }

  // A Zernio recusa conteúdo idêntico (mesma mídia e mesmo texto) enquanto outro igual está agendado
  // ou foi publicado há menos de 24h. As ocorrências de uma programação repetem a mesma imagem, então
  // a próxima igual só é enviada depois que a anterior saiu, e a recusa vira pendência, não erro final.
  const JANELA_REPETIDO_MS = 24 * 3600000;
  const AVISO_REPETIDO = 'Mesma imagem e texto já agendados ou publicados há menos de 24h (a Zernio recusa repetido). Este post é agendado sozinho quando liberar.';

  // Mesma mídia + mesmo texto = mesmo conteúdo para a Zernio
  function assinaturaConteudo(midia, texto) {
    return String(midia || '') + '|' + String(texto || '').trim();
  }

  // Publicação que levou a recusa de repetido (da Zernio ou o aviso acima): pode ser tentada de novo.
  function recusaRepetido(pub) {
    return !!(pub && pub.status === 'error' && /already scheduled|posted to this account|recusa repetido/i.test(pub.errorMsg || ''));
  }

  // Pode ser enviada de novo: recusa de repetido ou por conta desconectada, post segurado por uma pausa, ou erro em card cuja imagem foi trocada depois
  // (reagendar: true, gravado pelo painel ao trocar a imagem da opção na programação).
  function tentarDeNovo(pub) {
    if (!pub) return false;
    if (pub.status === 'pausado') return true;
    return recusaRepetido(pub) || (pub.status === 'error' && (pub.reagendar === true || Conexoes.erroDeConta(pub.errorMsg)));
  }

  // Esta publicação ainda prende o conteúdo na Zernio? (agendada, ou publicada há menos de 24h)
  function conteudoEmUso(pub, agoraMs) {
    if (!pub || !['sent', 'publishing', 'ok'].includes(pub.status)) return false;
    const t = Date.parse(pub.scheduledFor || pub.confirmedAt || pub.sentAt || pub.startedAt || '');
    return t > agoraMs - JANELA_REPETIDO_MS;
  }

  const api = {
    PREFIXO, iso, deslocar, diaSemana, pascoa, feriadosNacionais, ehFeriado,
    proximasDatas, escolherPelaOrdem, planejarRegra, dataHoraMs,
    JANELA_REPETIDO_MS, AVISO_REPETIDO, assinaturaConteudo, recusaRepetido, tentarDeNovo, conteudoEmUso, cardDaEmpresa, comImagemSeHouver,
    regraDoCard, cardAindaNaoSaiu, pausadaEm, encerradaEm, naoSaiEm, precisaSegurar
  };
  raiz.Programacao = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
