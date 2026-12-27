// Login com senha do painel. Publicar, cancelar e consultar posts na Zernio passam a exigir sessão
// quando o servidor estiver com EXIGIR_LOGIN_ZERNIO=1. A senha não fica salva no código: a sessão fica
// no navegador (Supabase). A recuperação de senha vai só para o e-mail que a pessoa digitar.
(function () {
  'use strict';

  // /api/auto-content: o "Gerar nova postagem" (acao tema) usa o mesmo login; o Modo Automático ignora o token.
  var ROTAS_PROTEGIDAS = ['/api/publish-zernio', '/api/zernio?acao=', '/api/auto-content'];
  var cliente = null;
  var botao = null;

  function sb() {
    if (cliente) return cliente;
    if (!window.supabase || typeof SUPABASE_URL === 'undefined') return null;
    cliente = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    cliente.auth.onAuthStateChange(function (evento) {
      if (evento === 'PASSWORD_RECOVERY') novaSenha();
      atualizarBotao();
    });
    return cliente;
  }

  function token() {
    var c = sb();
    if (!c) return Promise.resolve(null);
    return c.auth.getSession().then(function (r) {
      return r.data && r.data.session ? r.data.session.access_token : null;
    }, function () { return null; });
  }

  // Botão da lateral: "Entrar" ou "Sair", conforme a sessão
  function atualizarBotao() {
    if (!botao) return;
    token().then(function (t) {
      botao.innerHTML = ic(t ? 'sair' : 'entrar') + '<span>' + (t ? 'Sair' : 'Entrar') + '</span>';
      botao.setAttribute('data-logado', t ? '1' : '0');
    });
  }

  // Anexa o token nas rotas protegidas. Se o servidor responder 401, abre a tela de login.
  var fetchNativo = window.fetch.bind(window);
  window.fetch = function (entrada, init) {
    var url = typeof entrada === 'string' ? entrada : '';
    var protegida = ROTAS_PROTEGIDAS.some(function (r) { return url.indexOf(r) === 0; });
    if (!protegida) return fetchNativo(entrada, init);
    return token().then(function (t) {
      var cabecalhos = new Headers((init && init.headers) || {});
      if (t) cabecalhos.set('Authorization', 'Bearer ' + t);
      return fetchNativo(entrada, Object.assign({}, init || {}, { headers: cabecalhos }));
    }).then(function (resp) {
      if (resp.status === 401) abrirLogin(url.indexOf('/api/auto-content') === 0 ? 'Entre para gerar postagens com IA.' : 'Entre para publicar no Instagram.');
      return resp;
    });
  };

  // Janela, no mesmo estilo das outras (Esc e foco são tratados em painel-ui.js)
  function abrir(titulo) {
    fechar();
    var fundo = document.createElement('div');
    fundo.id = 'painel-login-fundo';
    fundo.className = 'sx-overlay on';
    fundo.innerHTML = '<div class="sx-box estreita"><div class="sx-head"><h3>' + titulo + '</h3>' +
      '<button type="button" class="sx-close" id="pl-fechar" aria-label="Fechar">' + ic('fechar') + '</button></div>' +
      '<div class="sx-body"><div id="pl-corpo"></div><p class="pl-msg" id="pl-msg" role="status"></p></div></div>';
    document.body.appendChild(fundo);
    document.getElementById('pl-fechar').onclick = fechar;
    fundo.onclick = function (e) { if (e.target === fundo) fechar(); };
    return document.getElementById('pl-corpo');
  }

  function fechar() {
    var f = document.getElementById('painel-login-fundo');
    if (!f) return;
    f.classList.remove('on');
    f.parentNode.removeChild(f);
    document.body.style.overflow = '';
  }

  function aviso(texto, erro) {
    var m = document.getElementById('pl-msg');
    if (!m) return;
    m.textContent = texto;
    m.className = 'pl-msg' + (erro ? ' erro' : '');
  }

  function campo(id, rotulo, tipo, autocompletar) {
    return '<label class="pz-rotulo">' + rotulo +
      '<input class="pz-campo" id="' + id + '" type="' + tipo + '" autocomplete="' + autocompletar + '" required></label>';
  }

  function valorDo(id) {
    var el = document.getElementById(id);
    return el ? el.value.trim() : '';
  }

  var FORMULARIO = '<form class="pl-form" id="pl-form" novalidate>' +
    campo('pl-email', 'E-mail', 'email', 'username') +
    campo('pl-senha', 'Senha', 'password', 'current-password') +
    '<button type="submit" class="pz-btn primario" id="pl-entrar">Entrar</button>' +
    '<button type="button" class="pl-link" id="pl-esqueci">Esqueci a senha</button></form>';

  function ligarFormulario() {
    document.getElementById('pl-form').onsubmit = function (e) { e.preventDefault(); entrar(); };
    document.getElementById('pl-esqueci').onclick = esqueci;
  }

  // Tela de entrada: o formulário fica na própria página (analise-app.js chama quando não há sessão)
  window.painelLoginEm = function (el) {
    if (!el) return;
    fechar();
    el.innerHTML = FORMULARIO + '<p class="pl-msg" id="pl-msg" role="status"></p>';
    ligarFormulario();
  };

  function abrirLogin(avisoInicial) {
    if (document.querySelector('#pz-entrar #pl-form')) { // a tela de entrada já está aberta
      if (avisoInicial) aviso(avisoInicial, true);
      document.getElementById('pl-email').focus();
      return;
    }
    abrir('Entrar no painel').innerHTML = (avisoInicial ? '<p class="sx-hint" style="margin-bottom:12px">' + avisoInicial + '</p>' : '') + FORMULARIO;
    ligarFormulario();
    document.getElementById('pl-email').focus();
  }

  function entrar() {
    var email = valorDo('pl-email');
    var senhaEl = document.getElementById('pl-senha');
    var senha = senhaEl ? senhaEl.value : '';
    if (!email || !senha) return aviso('Informe e-mail e senha.', true);
    var c = sb();
    if (!c) return aviso('Login indisponível agora. Recarregue a página.', true);
    aviso('Entrando...', false);
    c.auth.signInWithPassword({ email: email, password: senha }).then(function (r) {
      if (senhaEl) senhaEl.value = '';
      if (r.error) return aviso(/invalid login credentials/i.test(r.error.message) ? 'E-mail ou senha incorretos.' : 'Não entrou: ' + r.error.message, true);
      atualizarBotao();
      fechar();
    });
  }

  function esqueci() {
    var email = valorDo('pl-email');
    if (!email) return aviso('Digite o e-mail primeiro.', true);
    var c = sb();
    if (!c) return aviso('Login indisponível agora. Recarregue a página.', true);
    c.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/' }).then(function (r) {
      if (r.error) return aviso('Não foi possível enviar: ' + r.error.message, true);
      aviso('Enviamos um link para o e-mail. Abra-o neste mesmo navegador.', false);
    });
  }

  // Chega aqui quando a pessoa abre o link de recuperação do e-mail
  function novaSenha() {
    var corpo = abrir('Defina sua nova senha');
    corpo.innerHTML = '<div class="pl-form">' + campo('pl-nova', 'Nova senha (mínimo 8 caracteres)', 'password', 'new-password') +
      '<button type="button" class="pz-btn primario" id="pl-salvar">Salvar senha</button></div>';
    document.getElementById('pl-salvar').onclick = function () {
      var el = document.getElementById('pl-nova');
      var nova = el ? el.value : '';
      if (nova.length < 8) return aviso('Use pelo menos 8 caracteres.', true);
      sb().auth.updateUser({ password: nova }).then(function (r) {
        if (el) el.value = '';
        if (r.error) return aviso('Não foi possível salvar: ' + r.error.message, true);
        aviso('Senha salva. Você já está logado.', false);
        atualizarBotao();
        setTimeout(fechar, 1200);
      });
    };
  }

  function sair() {
    var c = sb();
    if (!c) return;
    c.auth.signOut().then(atualizarBotao);
  }

  function criarBotao() {
    var lugar = document.getElementById('lado-conta');
    if (!lugar) return;
    botao = document.createElement('button');
    botao.type = 'button';
    botao.id = 'painel-login-botao';
    botao.onclick = function () {
      if (botao.getAttribute('data-logado') === '1') sair(); else abrirLogin('');
    };
    lugar.appendChild(botao);
    atualizarBotao();
  }

  // A tela de entrada pode ter sido desenhada antes deste arquivo carregar: o formulário entra agora
  var espera = document.getElementById('pz-entrar');
  if (espera && !espera.firstChild) window.painelLoginEm(espera);

  sb(); // cria o cliente cedo, para tratar o link de recuperação de senha que volta na URL
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', criarBotao);
  else criarBotao();
})();
