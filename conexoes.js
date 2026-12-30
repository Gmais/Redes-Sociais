// Aviso de conta desconectada na Zernio, no topo de todas as telas do painel.
// A Meta derruba o acesso quando a senha do Instagram muda (ou por segurança) e, daí em diante, nada daquela
// marca é publicado. Antes, isso só aparecia, em inglês, dentro de cada post que falhava.
// Carrega antes do script do index.html, porque o primeiro desenho dos posts já usa Conexoes.erroDeConta().
(function (raiz) {
  'use strict';

  const NOMES = { academia: 'Academia', sorveteria: 'Sorveteria', gympulse: 'GympulsePro' };
  const ENDERECO_ZERNIO = 'https://zernio.com/dashboard';
  const INTERVALO_MS = 10 * 60000; // com a aba aberta
  const AO_VOLTAR_MS = 15000;      // ao voltar para a aba com alguma conta caída (a pessoa foi reconectar)

  // Recebe os perfis de /api/zernio?acao=health e devolve só as contas que não conseguem publicar.
  // Falha da própria consulta (Zernio fora do ar, chave ausente) não é conta desconectada: fica de fora.
  function contasComProblema(perfis) {
    return Object.keys(NOMES).map((id) => {
      const p = perfis && perfis[id];
      if (!p || p.ok) return null;
      let tipo = null;
      if (p.needsReconnect || p.tokenValid === false) tipo = 'desconectada';
      else if (Array.isArray(p.instagramAccountsNestaChave)) tipo = 'sumiu';
      else if (p.canPost === false) tipo = 'bloqueada';
      return tipo ? { id, nome: NOMES[id], usuario: p.username || '', tipo } : null;
    }).filter(Boolean);
  }

  // Recusa da Zernio por causa da conta, e não do post
  function erroDeConta(msg) {
    return /is disconnected and cannot be posted|access token is no longer valid|please reconnect your account/i.test(String(msg || ''));
  }

  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lista = (nomes) => (nomes.length < 2 ? nomes.join('') : nomes.slice(0, -1).join(', ') + ' e ' + nomes[nomes.length - 1]);
  const comUsuario = (c) => esc(c.nome) + (c.usuario ? ' (@' + esc(c.usuario) + ')' : '');

  function textoDoAviso(contas) {
    const de = (tipo) => contas.filter((c) => c.tipo === tipo);
    const frases = [];
    const caidas = de('desconectada');
    if (caidas.length) {
      frases.push('<b>Instagram desconectado: ' + lista(caidas.map(comUsuario)) + '.</b> '
        + 'Nada é publicado ' + (caidas.length > 1 ? 'nessas contas' : 'nessa conta') + ' até você reconectar na Zernio. '
        + 'Use a opção de reconectar, sem remover a conta: assim os posts agendados não se perdem.');
    }
    const sumidas = de('sumiu');
    if (sumidas.length) {
      frases.push('<b>Conta não encontrada na Zernio: ' + lista(sumidas.map(comUsuario)) + '.</b> '
        + 'Ela foi removida ou trocada, e nada é publicado até isso ser corrigido.');
    }
    const bloqueadas = de('bloqueada');
    if (bloqueadas.length) {
      frases.push('<b>Sem permissão para publicar: ' + lista(bloqueadas.map(comUsuario)) + '.</b> '
        + 'Veja o motivo na Zernio.');
    }
    // As chaves são separadas: Academia e Sorveteria numa conta da Zernio, GympulsePro em outra.
    if (contas.some((c) => c.id === 'gympulse')) frases.push('A GympulsePro fica em outro login da Zernio.');
    return frases.join(' ');
  }

  const api = { contasComProblema, erroDeConta, textoDoAviso };
  raiz.Conexoes = api;
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // ── Na página ──────────────────────────────────────────────────────────────
  let problemas = [];
  let ultima = 0;
  let consultando = null;

  function desenhar() {
    const el = document.getElementById('avisoContas');
    if (!el) return;
    el.hidden = !problemas.length;
    el.innerHTML = problemas.length
      ? ic('alerta') + '<p>' + textoDoAviso(problemas) + '</p><div class="aviso-contas-acoes">'
        + '<a class="pz-btn" href="' + ENDERECO_ZERNIO + '" target="_blank" rel="noopener">Abrir a Zernio</a>'
        + '<button type="button" class="pz-btn" onclick="Conexoes.jaReconectei(this)">Já reconectei</button></div>'
      : '';
  }

  // Devolve true quando a Zernio respondeu. Se a consulta falhar, o aviso fica como estava.
  function conferir() {
    if (consultando) return consultando;
    ultima = Date.now();
    consultando = fetch('/api/zernio?acao=health', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('status ' + r.status))))
      .then((d) => {
        if (!d || !d.profiles) return false;
        const antes = problemas;
        problemas = contasComProblema(d.profiles);
        desenhar();
        // Conta que voltou: os posts da programação recusados enquanto ela estava fora entram na fila de novo
        if (antes.some((c) => !contaCaida(c.id)) && typeof progAgendarPendentes === 'function') progAgendarPendentes();
        return true;
      })
      .catch(() => false)
      .finally(() => { consultando = null; });
    return consultando;
  }

  const contaCaida = (id) => problemas.some((c) => c.id === id);
  api.contaCaida = contaCaida;
  api.conferir = conferir;
  api.jaReconectei = async function (botao) {
    botao.disabled = true;
    const respondeu = await conferir();
    botao.disabled = false;
    if (!respondeu) showToast('A Zernio não respondeu. Tente de novo em instantes.');
    else if (problemas.length) showToast('Ainda sem conexão: ' + lista(problemas.map((c) => c.nome)) + '.');
    else showToast('Contas conectadas. Já dá para publicar.');
  };

  document.addEventListener('DOMContentLoaded', conferir);
  setInterval(() => { if (!document.hidden) conferir(); }, INTERVALO_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - ultima > (problemas.length ? AO_VOLTAR_MS : INTERVALO_MS)) conferir();
  });
})(typeof window !== 'undefined' ? window : globalThis);
