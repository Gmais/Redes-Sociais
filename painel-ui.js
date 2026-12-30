// Peças visuais usadas por todas as telas: ícones, miniaturas das mídias e comportamento das janelas.
// Carrega antes do script do index.html, porque o primeiro desenho dos posts já usa ic() e Mini.

// ── Ícones (traço único, cor do texto ao redor) ──────────────────────────────
const ICONES = {
  enviar: '<path d="M22 2 11 13"/><path d="m22 2-7 20-4-9-9-4Z"/>',
  calendario: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  historico: '<path d="M3 12a9 9 0 1 0 9-9 9.7 9.7 0 0 0-6.7 2.7L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>',
  grafico: '<path d="M3 3v18h18"/><path d="M18 17V9M13 17V5M8 17v-3"/>',
  ajustes: '<path d="M20 7h-9M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
  halter: '<path d="M7 6v12M17 6v12M3.5 9v6M20.5 9v6M7 12h10"/>',
  sorvete: '<path d="m7 11 4.1 10.3a1 1 0 0 0 1.8 0L17 11"/><path d="M17 7A5 5 0 0 0 7 7M17 7a2 2 0 0 1 0 4H7a2 2 0 0 1 0-4"/>',
  controle: '<path d="M6 12h4M8 10v4M15 13h.01M18 11h.01"/><path d="M17.3 5H6.7a4 4 0 0 0-4 3.6C2.6 9.4 2 14.5 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.4-1.4a2 2 0 0 1 1.4-.6h4.4a2 2 0 0 1 1.4.6L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.5-.6-6.6-.7-7.3a4 4 0 0 0-4-3.7Z"/>',
  mais: '<path d="M12 5v14M5 12h14"/>',
  fechar: '<path d="M18 6 6 18M6 6l12 12"/>',
  certo: '<path d="M20 6 9 17l-5-5"/>',
  baixo: '<path d="m6 9 6 6 6-6"/>',
  esquerda: '<path d="m15 18-6-6 6-6"/>',
  direita: '<path d="m9 18 6-6-6-6"/>',
  imagem: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  video: '<path d="m22 8-6 4 6 4V8Z"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  editar: '<path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
  copiar: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  lixo: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  alerta: '<path d="m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3Z"/><path d="M12 9v4M12 17h.01"/>',
  relogio: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  ia: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z"/><path d="M19 16v5M16.5 18.5h5"/>',
  atualizar: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5"/>',
  nuvem: '<path d="M17.5 19a4.5 4.5 0 1 0 0-9h-1.8A7 7 0 1 0 4 14.9"/><path d="M12 12v9M8 16l4-4 4 4"/>',
  pasta: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  entrar: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/>',
  sair: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  busca: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  trofeu: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.7V17c0 .6-.5 1-1 1.2C7.9 18.8 7 20.2 7 22M14 14.7V17c0 .6.5 1 1 1.2 1.1.6 2 2 2 3.8M18 2H6v7a6 6 0 0 0 12 0Z"/>',
  pausa: '<path d="M8 5v14M16 5v14"/>',
  repetir: '<path d="m17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3"/>',
  pessoas: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  mensagem: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"/>',
  alvo: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  arquivo: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
  baixar: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  fora: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  sobe: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
  desce: '<path d="m22 17-8.5-8.5-5 5L2 7"/><path d="M16 17h6v-6"/>'
};
function ic(nome) {
  return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + (ICONES[nome] || ICONES.imagem) + '</svg>';
}

// No HTML fixo da página, <span data-ic="nome"></span> recebe o ícone na abertura.
document.addEventListener('DOMContentLoaded', function preencherIcones() {
  document.querySelectorAll('[data-ic]').forEach((el) => { el.innerHTML = ic(el.dataset.ic); });
  if (typeof updateDriveConnectBtn === 'function') updateDriveConnectBtn(typeof hasValidDriveToken === 'function' && hasValidDriveToken());
});

// ── Miniaturas ───────────────────────────────────────────────────────────────
// As mídias têm em média 1,5 MB. A lista baixa cada uma só quando ela chega perto da tela e guarda no
// navegador uma cópia de poucos KB: nas próximas aberturas a miniatura não baixa nada.
const Mini = (function () {
  const PREFIXO = 'mini_';
  const LIMITE = 80;
  const falhou = new Set();
  const chave = (url) => {
    let h = 0;
    for (let i = 0; i < url.length; i++) h = (h * 31 + url.charCodeAt(i)) | 0;
    return PREFIXO + (h >>> 0).toString(36) + '_' + url.length;
  };
  const ler = (url) => { try { return localStorage.getItem(chave(url)); } catch (e) { return null; } };
  function guardar(img) {
    const url = img.dataset.url;
    if (!url || img.src.startsWith('data:') || ler(url)) return;
    try {
      const w = 96, h = 120, esc = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const lw = img.naturalWidth * esc, lh = img.naturalHeight * esc;
      c.getContext('2d').drawImage(img, (w - lw) / 2, (h - lh) / 2, lw, lh);
      const dado = c.toDataURL('image/jpeg', 0.72);
      const chaves = Object.keys(localStorage).filter((k) => k.startsWith(PREFIXO));
      if (chaves.length >= LIMITE) chaves.slice(0, 20).forEach((k) => localStorage.removeItem(k));
      localStorage.setItem(chave(url), dado);
    } catch (e) { /* servidor sem CORS ou navegador cheio: a miniatura só não fica guardada */ }
  }
  function erro(img) { falhou.add(img.dataset.url); img.remove(); }
  // Só o Storage do painel aceita leitura da imagem pelo navegador; nos outros, pedir isso impediria a imagem de abrir.
  function html(url) {
    if (!url || falhou.has(url)) return '';
    const u = String(url).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    const cors = /^https:\/\/[a-z0-9]+\.supabase\.co\//.test(url) ? ' crossorigin="anonymous"' : '';
    const pronta = ler(url);
    return '<img src="' + (pronta || u) + '" data-url="' + u + '"' + (pronta ? '' : cors) + ' alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onload="Mini.guardar(this)" onerror="Mini.erro(this)">';
  }
  return { html, guardar, erro };
})();

// ── Janelas: Esc fecha, a página de trás não rola e o que foi digitado não se perde por engano ──
(function () {
  const aberta = (el) => el.classList.contains('on') || el.classList.contains('open');
  const abertas = () => Array.from(document.querySelectorAll('.modal-overlay, .sx-overlay')).filter(aberta);
  const topo = () => abertas().sort((a, b) => (Number(getComputedStyle(b).zIndex) || 0) - (Number(getComputedStyle(a).zIndex) || 0))[0];
  const podeFechar = (el) => el.dataset.mexeu !== '1' || confirm('Descartar o que você escreveu?');
  let voltarPara = null;

  document.addEventListener('input', (e) => {
    const el = e.target.closest && e.target.closest('.modal-overlay, .sx-overlay');
    if (el && /^(TEXTAREA|INPUT)$/.test(e.target.tagName) && !/^(checkbox|file|search|date|time)$/.test(e.target.type)) el.dataset.mexeu = '1';
  });
  // Clique fora da janela: se há texto digitado, pergunta antes de fechar.
  document.addEventListener('click', (e) => {
    const el = e.target;
    if (el.classList && (el.classList.contains('modal-overlay') || el.classList.contains('sx-overlay')) && !podeFechar(el)) e.stopPropagation();
  }, true);
  document.addEventListener('keydown', (e) => {
    const el = topo();
    if (!el) return;
    if (e.key === 'Escape') {
      if (el.dataset.busy === '1' || document.querySelector('.picker-dialog')) return;
      const x = el.querySelector('.modal-close, .sx-close');
      if (x && podeFechar(el)) x.click();
      return;
    }
    if (e.key !== 'Tab') return;
    // O foco do teclado fica dentro da janela aberta
    const itens = Array.from(el.querySelectorAll('button, a[href], input, select, textarea, summary')).filter((i) => !i.disabled && i.offsetParent);
    if (!itens.length) return;
    const primeiro = itens[0], ultimo = itens[itens.length - 1];
    if (!el.contains(document.activeElement)) { e.preventDefault(); primeiro.focus(); }
    else if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
  });

  function acompanhar(el) {
    if (el.dataset.acompanhada) return;
    el.dataset.acompanhada = '1';
    const caixa = el.querySelector('.modal, .modal-box, .sx-box');
    if (caixa) { caixa.setAttribute('role', 'dialog'); caixa.setAttribute('aria-modal', 'true'); }
    let antes = false;
    const conferir = () => {
      const agora = aberta(el);
      if (agora === antes) return;
      antes = agora;
      el.dataset.mexeu = '';
      if (agora) { if (abertas().length === 1) voltarPara = document.activeElement; }
      else if (!abertas().length && voltarPara && voltarPara.isConnected) voltarPara.focus({ preventScroll: true });
      document.body.style.overflow = abertas().length ? 'hidden' : '';
    };
    new MutationObserver(conferir).observe(el, { attributes: true, attributeFilter: ['class'] });
    conferir();
  }
  const varrer = () => document.querySelectorAll('.modal-overlay, .sx-overlay').forEach(acompanhar);
  document.addEventListener('DOMContentLoaded', () => {
    varrer();
    new MutationObserver(varrer).observe(document.body, { childList: true });
  });
})();
