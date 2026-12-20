'use strict';
// Imagens das programações ficam guardadas de forma permanente no Storage do Supabase do painel
// (bucket público "programacao"). O endereço temporário da Zernio (media.zernio.com/temp/...) é apagado
// em ~7 dias, e era ele que a programação guardava: depois de uma semana o rodízio quebrava com
// "Image not found" / "Some media files failed to upload" (30/11/2026).
//
// Na hora de agendar, a imagem permanente é copiada para a Zernio (presign + PUT) e o post usa essa
// cópia nova. Endereços que não são do nosso Storage passam direto, como antes.

const ZERNIO_BASE = 'https://zernio.com/api/v1';
const STORAGE_PUBLICO = 'https://ggphrgfgckpsspbsguhp.supabase.co/storage/v1/object/public/';
const TIMEOUT_MS = 60 * 1000;

function ehPermanente(url) {
  return String(url || '').startsWith(STORAGE_PUBLICO);
}

// Endereço temporário da Zernio: some em ~7 dias e depois a publicação falha com "Some media files failed to upload".
const TEMPORARIA_ZERNIO = /^https:\/\/media\.zernio\.com\/temp\//i;
const MSG_VENCIDA = 'A imagem desta opção venceu na Zernio (o endereço temporário dura ~7 dias). Envie a imagem de novo na programação.';

function ehTemporariaZernio(url) {
  return TEMPORARIA_ZERNIO.test(String(url || ''));
}

// A imagem temporária da Zernio já foi apagada? Só olha endereços temporários; qualquer falha de rede
// conta como "não sei" (false), para nunca barrar um post por um erro passageiro.
async function imagemVenceu(url, f = fetch) {
  if (!ehTemporariaZernio(url)) return false;
  try {
    const r = await f(url, { method: 'HEAD', signal: AbortSignal.timeout(15 * 1000) });
    return r.status === 404 || r.status === 410 || r.status === 403;
  } catch (e) {
    return false;
  }
}

// Devolve um endereço que a Zernio aceita agora. f = fetch (injetável nos testes).
async function urlParaZernio(url, apiKey, f = fetch) {
  if (!ehPermanente(url)) {
    // Imagem vencida na Zernio: avisa agora, com o motivo claro, em vez de deixar a Zernio falhar na hora de postar.
    if (await imagemVenceu(url, f)) throw new Error(MSG_VENCIDA);
    return url;
  }
  const arquivo = await f(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!arquivo.ok) throw new Error('Imagem da programação não encontrada no Storage (HTTP ' + arquivo.status + '). Envie a imagem de novo na programação.');
  const tipo = String((arquivo.headers && arquivo.headers.get && arquivo.headers.get('content-type')) || 'image/jpeg').split(';')[0];
  const bytes = Buffer.from(await arquivo.arrayBuffer());
  const nome = decodeURIComponent(url.split('/').pop().split('?')[0]) || 'programacao.jpg';
  const presign = await f(`${ZERNIO_BASE}/media/presign`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename: nome, contentType: tipo, size: bytes.length }),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  const p = await presign.json().catch(() => ({}));
  if (!presign.ok || !p.uploadUrl || !p.publicUrl) throw new Error('Zernio não preparou o envio da imagem: ' + (p.error || 'status ' + presign.status));
  const put = await f(p.uploadUrl, { method: 'PUT', headers: { 'Content-Type': tipo }, body: bytes, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!put.ok) throw new Error('Falha ao enviar a imagem para a Zernio (status ' + put.status + ')');
  return p.publicUrl;
}

module.exports = { urlParaZernio, ehPermanente, ehTemporariaZernio, imagemVenceu, MSG_VENCIDA, STORAGE_PUBLICO };
