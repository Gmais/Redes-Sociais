// Publica posts no Instagram (Academia, Sorveteria e GympulsePro) via Zernio API.
// As chaves de API ficam só aqui no backend — nunca chegam ao navegador.

// Não é segredo: são apenas os IDs das contas já conectadas no Zernio.
// Academia e Sorveteria estão na mesma conta Zernio (ZERNIO_API_KEY).
// GympulsePro está numa conta Zernio separada (ZERNIO_API_KEY_GYMPULSE).
// Pra trocar a conta de Instagram de uma marca, basta criar no Vercel a variável
// ZERNIO_ACCOUNT_ACADEMIA / ZERNIO_ACCOUNT_SORVETERIA / ZERNIO_ACCOUNT_GYMPULSE com o
// ID da nova conta conectada na Zernio (sem mexer no código). Sem a variável, vale o ID abaixo.
const PROFILE_CONFIG = {
  academia: { accountId: process.env.ZERNIO_ACCOUNT_ACADEMIA || '6ace80c0a737012bc49cb80c', apiKeyEnv: 'ZERNIO_API_KEY' },
  sorveteria: { accountId: process.env.ZERNIO_ACCOUNT_SORVETERIA || '6a3916335f7d1751ab4afbe3', apiKeyEnv: 'ZERNIO_API_KEY' },
  gympulse: { accountId: process.env.ZERNIO_ACCOUNT_GYMPULSE || '6a3920625f7d1751ab4b6fdc', apiKeyEnv: 'ZERNIO_API_KEY_GYMPULSE' }
};

const ZERNIO_BASE = 'https://zernio.com/api/v1';

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

const { exigirLogin } = require('../lib/zernio-login');
const { urlParaZernio, ehPermanente } = require('../lib/zernio/midia-permanente');

module.exports = async (req, res) => {
  if (!(await exigirLogin(req, res))) return;
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método não permitido' });
    return;
  }

  try {
    const raw = await readBody(req);
    const { profile, caption, fileName, mimeType, base64, format, zernioUrl, scheduledFor, mediaType } = JSON.parse(raw);

    const config = PROFILE_CONFIG[profile];
    if (!config) {
      res.status(400).json({ error: 'Perfil sem publicação automática configurada: ' + profile });
      return;
    }
    const accountId = config.accountId;
    const apiKey = process.env[config.apiKeyEnv] || process.env.ZERNIO_API_KEY;
    if (!apiKey) {
      res.status(500).json({ error: config.apiKeyEnv + ' não configurada no Vercel.' });
      return;
    }

    let publicUrl = zernioUrl;
    // Imagem permanente das programações (Storage do painel): copia para a Zernio antes de publicar.
    if (publicUrl && ehPermanente(publicUrl)) {
      try { publicUrl = await urlParaZernio(publicUrl, apiKey); } catch (e) {
        res.status(502).json({ error: e.message || 'Falha ao preparar a imagem da programação.' });
        return;
      }
    }

    if (!publicUrl) {
      // Caminho antigo: sem URL pronta, baixa/sobe a imagem agora mesmo.
      if (!base64 || !fileName || !mimeType) {
        res.status(400).json({ error: 'Imagem ausente no envio.' });
        return;
      }
      if (base64.length > 6_000_000) {
        res.status(413).json({ error: 'Imagem muito grande para publicar via API. Use uma imagem menor que 4MB.' });
        return;
      }
      const buffer = Buffer.from(base64, 'base64');

      const presignRes = await fetch(`${ZERNIO_BASE}/media/presign`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ filename: fileName, contentType: mimeType })
      });
      const presignData = await presignRes.json();
      if (!presignRes.ok) {
        res.status(502).json({ error: 'Falha ao gerar URL de upload no Zernio: ' + (presignData.error || JSON.stringify(presignData)) });
        return;
      }

      const uploadRes = await fetch(presignData.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': mimeType },
        body: buffer
      });
      if (!uploadRes.ok) {
        res.status(502).json({ error: 'Falha ao enviar a imagem para o Zernio (status ' + uploadRes.status + ').' });
        return;
      }
      publicUrl = presignData.publicUrl;
    }

    // Com scheduledFor (ISO, no futuro) a própria Zernio agenda e publica no
    // horário; sem ele (ou se já passou), publica imediatamente.
    let scheduleAt = null;
    if (scheduledFor) {
      const ms = Date.parse(scheduledFor);
      if (isNaN(ms)) {
        res.status(400).json({ error: 'Data/hora de agendamento inválida.' });
        return;
      }
      if (ms > Date.now() + 60000) scheduleAt = new Date(ms).toISOString();
    }

    // Imagem ou vídeo? A Zernio recusa (400) quando o "type" contradiz a extensão
    // do arquivo — era o que derrubava todo vídeo ("type is image but URL
    // extension suggests video"). Decide por: campo explícito, MIME ou extensão.
    const isVideo = mediaType === 'video'
      || /^video\//i.test(mimeType || '')
      || /\.(mp4|mov|m4v|webm|avi|mpeg)(\?|#|$)/i.test(String(publicUrl || ''));

    // Cria o post (agendado ou publicando imediatamente).
    // Stories são 9:16 e usam contentType:'story' (imagem ou vídeo). Vídeo único
    // fora de Story é publicado pela Zernio como Reel (sem contentType, e
    // continua aparecendo no feed). Imagem de Post/Carrossel fica no padrão de
    // feed (sem platformSpecificData), que aceita proporção 0.75–1.91.
    const platformTarget = { platform: 'instagram', accountId };
    if ((format || '').toLowerCase() === 'story') {
      platformTarget.platformSpecificData = { contentType: 'story' };
    }

    const postRes = await fetch(`${ZERNIO_BASE}/posts`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        content: caption || '',
        mediaItems: [{ type: isVideo ? 'video' : 'image', url: publicUrl }],
        platforms: [platformTarget],
        ...(scheduleAt
          ? { scheduledFor: scheduleAt, timezone: 'America/Sao_Paulo' }
          : { publishNow: true })
      })
    });
    const postData = await postRes.json();
    if (!postRes.ok) {
      res.status(502).json({ error: 'Zernio recusou a publicação: ' + (postData.error || JSON.stringify(postData)) });
      return;
    }

    res.status(200).json({ ok: true, postId: postData.post ? postData.post._id : postData._id, scheduledFor: scheduleAt, raw: postData });
  } catch (e) {
    res.status(500).json({ error: e.message || 'Erro inesperado ao publicar.' });
  }
};
