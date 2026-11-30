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

// Devolve um endereço que a Zernio aceita agora. f = fetch (injetável nos testes).
async function urlParaZernio(url, apiKey, f = fetch) {
  if (!ehPermanente(url)) return url;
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

module.exports = { urlParaZernio, ehPermanente, STORAGE_PUBLICO };
