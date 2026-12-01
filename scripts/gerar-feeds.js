const fs = require('fs');
const path = require('path');

const SITE_URL = 'https://compradodia.com.br';
const SITE_TITLE = 'Compra do Dia - Melhores Ofertas e Achadinhos';
const SITE_DESC = 'Seleção diária de ofertas verificadas e produtos com ótimo custo-benefício no Mercado Livre.';

// Pastas ou arquivos para ignorar no sitemap e feed
const IGNORAR = new Set([
  '404.html',
  'sobre.html',
  'privacidade.html',
  'termos.html',
  'afiliados.html',
  'template.html',
  'google' // ignora arquivos de verificação do Search Console
]);

function listarHtml(dir, baseDir = dir) {
  let resultados = [];
  const itens = fs.readdirSync(dir, { withFileTypes: true });

  for (const item of itens) {
    if (item.name.startsWith('.') || item.name === 'node_modules' || item.name === 'scripts') continue;
    const fullPath = path.join(dir, item.name);

    if (item.isDirectory()) {
      resultados = resultados.concat(listarHtml(fullPath, baseDir));
    } else if (item.isFile() && item.name.endsWith('.html')) {
      const relPath = path.relative(baseDir, fullPath).replace(/\\/g, '/');
      const deveIgnorar = Array.from(IGNORAR).some(ig => relPath.startsWith(ig) || item.name === ig);
      if (!deveIgnorar) {
        const stats = fs.statSync(fullPath);
        const conteudo = fs.readFileSync(fullPath, 'utf8');
        resultados.push({ relPath, mtime: stats.mtime, conteudo });
      }
    }
  }
  return resultados;
}

function extrairMeta(html) {
  const titleMatch = html.match(/<title>(.*?)<\/title>/i);
  const descMatch = html.match(/<meta\s+name=["']description["']\s+content=["'](.*?)["']/i);
  const imgMatch = html.match(/<meta\s+property=["']og:image["']\s+content=["'](.*?)["']/i) ||
                   html.match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i);

  return {
    title: titleMatch ? titleMatch[1].replace(/\s*\|\s*Compra do Dia.*/i, '').trim() : 'Oferta do Dia',
    description: descMatch ? descMatch[1].trim() : SITE_DESC,
    image: imgMatch ? imgMatch[1].trim() : ''
  };
}

function escaparXml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const raiz = path.resolve(__dirname, '..');
const paginas = listarHtml(raiz).sort((a, b) => b.mtime - a.mtime);

// 1. Gerar sitemap.xml
const urlsSitemap = paginas.map(p => {
  const url = p.relPath === 'index.html' ? `${SITE_URL}/` : `${SITE_URL}/${p.relPath}`;
  const priority = p.relPath === 'index.html' ? '1.0' : '0.8';
  const lastmod = p.mtime.toISOString().split('T')[0];
  return `  <url>\n    <loc>${url}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <priority>${priority}</priority>\n  </url>`;
}).join('\n');

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsSitemap}\n</urlset>\n`;
fs.writeFileSync(path.join(raiz, 'sitemap.xml'), sitemapXml, 'utf8');

// 2. Gerar feed.xml (RSS para Pinterest e agregadores)
const postsRss = paginas
  .filter(p => p.relPath !== 'index.html')
  .slice(0, 30)
  .map(p => {
    const meta = extrairMeta(p.conteudo);
    const url = `${SITE_URL}/${p.relPath}`;
    const enclosure = meta.image ? `\n      <enclosure url="${escaparXml(meta.image)}" type="image/jpeg" />` : '';
    return `    <item>
      <title>${escaparXml(meta.title)}</title>
      <link>${url}</link>
      <guid>${url}</guid>
      <pubDate>${p.mtime.toUTCString()}</pubDate>
      <description>${escaparXml(meta.description)}</description>${enclosure}
    </item>`;
  }).join('\n');

const feedXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escaparXml(SITE_TITLE)}</title>
    <link>${SITE_URL}/</link>
    <description>${escaparXml(SITE_DESC)}</description>
    <language>pt-br</language>
    <atom:link href="${SITE_URL}/feed.xml" rel="self" type="application/rss+xml" />
${postsRss}
  </channel>
</rss>\n`;

fs.writeFileSync(path.join(raiz, 'feed.xml'), feedXml, 'utf8');
console.log(`Sucesso: sitemap.xml (${paginas.length} URLs) e feed.xml gerados.`);
