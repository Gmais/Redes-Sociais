// Prepara os logos do ranking mensal (rodar de novo só se um logo mudar):
//   node scripts/preparar-logos-ranking.js <academia.png> <gympulse.png>
// Os PNGs de entrada são os logos do painel (chaves brand_academia_logo e brand_gympulse_logo).
// Saída em assets/ranking-mensal/:
//   logo-academia-claro.png   fundo branco vira transparente, margens recortadas
//   logo-academia-escuro.png  texto em branco, bolinhas com a cor original e opacas
//   logo-gympulse.png         margens recortadas
// Sem dependência nova: resvg lê os pixels e o PNG é gravado aqui mesmo (zlib).

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { Resvg } = require('@resvg/resvg-js');

function lerPixels(arquivo) {
  const b = fs.readFileSync(arquivo);
  const w = b.readUInt32BE(16);
  const h = b.readUInt32BE(20);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><image width="${w}" height="${h}" href="data:image/png;base64,${b.toString('base64')}"/></svg>`;
  return { w, h, px: Buffer.from(new Resvg(svg).render().pixels) };
}

// PNG RGBA 8 bits, sem filtro
function gravarPng(arquivo, w, h, px) {
  const crcTab = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcTab[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const bloco = (tipo, dados) => {
    const t = Buffer.from(tipo);
    const len = Buffer.alloc(4); len.writeUInt32BE(dados.length);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, dados])));
    return Buffer.concat([len, t, dados, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const linhas = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) px.copy(linhas, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  fs.writeFileSync(arquivo, Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloco('IHDR', ihdr), bloco('IDAT', zlib.deflateSync(linhas, { level: 9 })), bloco('IEND', Buffer.alloc(0)),
  ]));
}

// Branco -> transparente ("color to alpha"), preservando a suavização das bordas
function brancoParaTransparente({ w, h, px }) {
  for (let i = 0; i < px.length; i += 4) {
    const a = Math.max(255 - px[i], 255 - px[i + 1], 255 - px[i + 2]) / 255;
    const aOrig = px[i + 3] / 255;
    if (a <= 0.02) { px[i + 3] = 0; continue; }
    for (let k = 0; k < 3; k++) px[i + k] = Math.max(0, Math.min(255, Math.round((px[i + k] - 255 * (1 - a)) / a)));
    px[i + 3] = Math.round(a * aOrig * 255);
  }
  return { w, h, px };
}

// Versão para fundo escuro, a partir do logo ORIGINAL (fundo branco): o que não é branco puro fica
// opaco com a cor original (as bolinhas claras não viram marrom sobre o escuro) e o texto preto/cinza
// vira branco. A borda suave sai da distância até o branco.
function paraFundoEscuro({ w, h, px }) {
  const out = Buffer.from(px);
  for (let i = 0; i < out.length; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2];
    const min = Math.min(r, g, b);
    const max = Math.max(r, g, b);
    const a = Math.min(1, (255 - min) / 40) * (px[i + 3] / 255);
    if (max - min < 40 && min < 200) { out[i] = 255; out[i + 1] = 255; out[i + 2] = 255; } // cinza/preto do texto (o rosa claro da bolinha fica)
    out[i + 3] = Math.round(a * 255);
  }
  return { w, h, px: out };
}

function recortar({ w, h, px }, margem = 4) {
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (px[(y * w + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  x0 = Math.max(0, x0 - margem); y0 = Math.max(0, y0 - margem);
  x1 = Math.min(w - 1, x1 + margem); y1 = Math.min(h - 1, y1 + margem);
  const nw = x1 - x0 + 1;
  const nh = y1 - y0 + 1;
  const out = Buffer.alloc(nw * nh * 4);
  for (let y = 0; y < nh; y++) px.copy(out, y * nw * 4, ((y0 + y) * w + x0) * 4, ((y0 + y) * w + x1 + 1) * 4);
  return { w: nw, h: nh, px: out };
}

if (require.main === module) {
  const [academia, gympulse] = process.argv.slice(2);
  if (!academia || !gympulse) {
    console.error('uso: node scripts/preparar-logos-ranking.js <academia.png> <gympulse.png>');
    process.exit(1);
  }
  const dir = path.join(__dirname, '..', 'assets', 'ranking-mensal');
  fs.mkdirSync(dir, { recursive: true });
  const ac = recortar(brancoParaTransparente(lerPixels(academia)));
  gravarPng(path.join(dir, 'logo-academia-claro.png'), ac.w, ac.h, ac.px);
  const acEsc = recortar(paraFundoEscuro(lerPixels(academia)));
  gravarPng(path.join(dir, 'logo-academia-escuro.png'), acEsc.w, acEsc.h, acEsc.px);
  const gp = recortar(lerPixels(gympulse));
  gravarPng(path.join(dir, 'logo-gympulse.png'), gp.w, gp.h, gp.px);
  console.log('academia', ac.w + 'x' + ac.h, '| gympulse', gp.w + 'x' + gp.h);
}

module.exports = { brancoParaTransparente, paraFundoEscuro, recortar, gravarPng, lerPixels };
