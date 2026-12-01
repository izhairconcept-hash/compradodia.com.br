import fs from "fs";
import path from "path";
import { GoogleGenAI } from "@google/genai";
import { gerarHtmlArtigo } from "./template-artigo.js";

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const SHEETS_WEBAPP_URL = process.env.SHEETS_WEBAPP_URL;
const SHEETS_SECRET = process.env.SHEETS_SECRET;
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;
const TELEGRAM_CHANNEL_ID = process.env.TELEGRAM_CHANNEL_ID || "@compradodiaoficial";

function normalizarUrl(url, fallback) {
  const limpa = String(url || "").trim();
  if (!limpa) return fallback;
  return limpa.startsWith("http") ? limpa : `https://${limpa}`;
}

const LINK_CANAL_TELEGRAM = normalizarUrl(process.env.LINK_CANAL_TELEGRAM, "https://t.me/compradodiaoficial");
const LINK_GRUPO_WHATSAPP = normalizarUrl(process.env.LINK_GRUPO_WHATSAPP, "");

const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });

const SITE_URL = "https://compradodia.com.br";
const PASTA_ARTIGOS = path.resolve("artigos");
const LIMITE_POSTS_POR_EXECUCAO = 1;

function extrairObjetoJSON(texto) {
  const limpo = (texto || "").replace(/```json|```/gi, "").trim();
  const inicio = limpo.indexOf("{");
  const fim = limpo.lastIndexOf("}");
  if (inicio === -1 || fim === -1) {
    throw new Error("Resposta do Gemini não contém um JSON válido.");
  }
  return JSON.parse(limpo.slice(inicio, fim + 1));
}

function escaparXml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function enviarTelegram(chatId, texto) {
  if (!TELEGRAM_BOT_TOKEN || !chatId) return;
  const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: texto,
      parse_mode: "HTML",
      disable_web_page_preview: false
    })
  });
  const data = await res.json();
  if (!data.ok) {
    console.warn(`⚠️ Aviso Telegram (${chatId}):`, data.description);
  }
}

async function buscarFilaAprovada() {
  const separador = SHEETS_WEBAPP_URL.includes("?") ? "&" : "?";
  const url = `${SHEETS_WEBAPP_URL}${separador}token=${encodeURIComponent(SHEETS_SECRET)}`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Falha ao consultar planilha: HTTP ${res.status}`);
  }

  const dados = await res.json();
  const rows = Array.isArray(dados) ? dados : (dados.items || dados.itens || []);

  return rows.filter((item) => {
    const status = String(item.status || "").trim().toUpperCase();
    const linkAfiliado = String(item.link_afiliado_ml || "").trim();
    return status === "PENDENTE" && linkAfiliado.startsWith("http");
  });
}

async function gerarConteudoComGemini(item) {
  const prompt = `
Você é um redator especialista em análises de produtos e guias de compra claros, confiáveis e objetivos para o público 55+ e 60+ no Brasil, escrevendo para o portal Compra do Dia.

Crie um artigo completo e persuasivo sobre o produto abaixo:
- Produto: ${item.produto}
- Categoria: ${item.categoria}
- Preço médio: R$ ${item.preco_medio}
- Formato: ${item.tipo_post || "REVIEW_INDIVIDUAL"}

Diretrizes:
1. Linguagem acolhedora, direta, sem jargões técnicos complicados, destacando facilidade de uso, segurança, conforto e durabilidade.
2. Estruture "conteudoHtml" usando apenas tags HTML semânticas (<p>, <h2>, <h3>, <ul>, <li>, <strong>) com:
   - Um quadro de resumo inicial em <ul> com 3 itens: <strong>Ideal para:</strong> ..., <strong>Principal vantagem:</strong> ..., <strong>Ponto de atenção:</strong> ...
   - Introdução explicando para quem o produto é ideal;
   - Principais benefícios e pontos positivos no dia a dia;
   - O que observar antes de comprar;
   - Veredito final.
3. Inclua 3 perguntas frequentes práticas em "faq".
4. Crie uma chamada curta e atrativa ("chamadaTelegram") para postar no canal do Telegram (sem colocar o link, pois o script adicionará os botões/links).

Retorne APENAS um objeto JSON válido:
{
  "titulo": "Título atraente para SEO (até 65 caracteres)",
  "metaDescricao": "Resumo claro para o Google (até 155 caracteres)",
  "conteudoHtml": "<p>...</p><h2>...</h2>...",
  "faq": [
    { "pergunta": "...", "resposta": "..." }
  ],
  "chamadaTelegram": "Texto curto com 2 ou 3 tópicos destacando o benefício e o preço médio"
}
`;

  const modelos = ["gemini-3.6-flash", "gemini-2.5-flash"];
  let ultimoErro;

  for (const modelo of modelos) {
    for (let tentativa = 1; tentativa <= 2; tentativa++) {
      try {
        const response = await ai.models.generateContent({
          model: modelo,
          contents: prompt,
          config: { responseMimeType: "application/json" }
        });
        return extrairObjetoJSON(response.text);
      } catch (err) {
        ultimoErro = err;
        console.warn(`⚠️ Falha no modelo ${modelo} (tentativa ${tentativa}):`, err.message);
        await new Promise((r) => setTimeout(r, 2500));
      }
    }
  }

  throw ultimoErro;
}

function obterArtigosExistentes() {
  if (!fs.existsSync(PASTA_ARTIGOS)) {
    fs.mkdirSync(PASTA_ARTIGOS, { recursive: true });
  }

  return fs
    .readdirSync(PASTA_ARTIGOS)
    .filter((f) => f.endsWith(".html"))
    .map((arquivo) => {
      const fullPath = path.join(PASTA_ARTIGOS, arquivo);
      const stats = fs.statSync(fullPath);
      const slug = arquivo.replace(".html", "");
      const html = fs.readFileSync(fullPath, "utf-8");
      const matchTitulo = html.match(/<h1>(.*?)<\/h1>/i);
      const matchDesc = html.match(/<meta name="description" content="(.*?)">/i);
      const matchCat = html.match(/<span class="badge">(.*?)<\/span>/i);

      return {
        arquivo,
        slug,
        mtime: stats.mtime,
        titulo: matchTitulo ? matchTitulo[1] : slug,
        desc: matchDesc ? matchDesc[1] : "",
        cat: matchCat ? matchCat[1].trim() : "Oferta"
      };
    })
    .sort((a, b) => b.mtime - a.mtime);
}

function gerarBlocoRelacionados(categoriaAtual, slugAtual) {
  const todos = obterArtigosExistentes().filter((a) => a.slug !== slugAtual);
  const mesmaCat = todos.filter((a) => a.cat.toLowerCase() === String(categoriaAtual || "").toLowerCase());
  const selecionados = [...mesmaCat, ...todos.filter((a) => !mesmaCat.includes(a))].slice(0, 3);

  if (selecionados.length === 0) return "";

  const itens = selecionados
    .map(
      (art) =>
        `<li style="margin-bottom:10px;"><a href="/artigos/${art.arquivo}" style="color:#0369a1;font-weight:700;text-decoration:none;font-size:1.05rem;">${art.titulo}</a></li>`
    )
    .join("\n");

  return `
    <section style="margin-top:32px;padding:20px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
      <h3 style="margin-top:0;color:#0f172a;font-size:1.2rem;">📚 Veja também outras análises recomendadas:</h3>
      <ul style="padding-left:20px;margin-bottom:0;">
        ${itens}
      </ul>
    </section>`;
}

async function marcarComoPublicado(slug) {
  const res = await fetch(SHEETS_WEBAPP_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: SHEETS_SECRET,
      action: "mark_published",
      slug: slug,
      status: "PUBLICADO"
    })
  });
  const json = await res.json();
  console.log(`✅ Status atualizado na planilha para "${slug}":`, JSON.stringify(json));
}

function atualizarIndexESitemap() {
  const artigos = obterArtigosExistentes();
  const categoriasUnicas = [...new Set(artigos.map((a) => a.cat))];

  const botoesFiltro = [
    `<button class="cat-btn ativo" onclick="filtrar('todos', this)">Todas as Análises</button>`,
    ...categoriasUnicas.map(
      (cat) => `<button class="cat-btn" onclick="filtrar('${cat.replace(/'/g, "\\'")}', this)">${cat}</button>`
    )
  ].join("\n      ");

  const botaoWhatsappTopo = LINK_GRUPO_WHATSAPP
    ? `<a href="${LINK_GRUPO_WHATSAPP}" target="_blank" rel="noopener" style="display:inline-block;background:#16a34a;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:700;font-size:1rem;">Entrar no Grupo WhatsApp</a>`
    : "";

  const cardsHtml = artigos
    .map(
      (art) => `
        <article data-categoria="${art.cat}" style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px;margin-bottom:16px;box-shadow:0 2px 8px rgba(15,23,42,0.04);">
          <span style="display:inline-block;background:#e0f2fe;color:#0369a1;font-size:0.8rem;font-weight:700;padding:3px 10px;border-radius:999px;margin-bottom:8px;">${art.cat}</span>
          <h2 style="margin:0 0 8px 0;font-size:1.3rem;"><a href="/artigos/${art.arquivo}" style="color:#0f172a;text-decoration:none;">${art.titulo}</a></h2>
          <p style="margin:0 0 12px 0;color:#475569;font-size:1rem;">${art.desc}</p>
          <a href="/artigos/${art.arquivo}" style="display:inline-block;background:#0f172a;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:700;font-size:1rem;">Ler Análise Completa →</a>
        </article>`
    )
    .join("\n");

  const indexHtml = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Compra do Dia | Achados e Análises Verificadas do Mercado Livre</title>
  <meta name="description" content="Curadoria diária de ofertas, análises honestas e produtos úteis selecionados no Mercado Livre.">
  <link rel="canonical" href="${SITE_URL}/">
  <link rel="alternate" type="application/rss+xml" title="Compra do Dia RSS" href="${SITE_URL}/feed.xml">
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "name": "Compra do Dia",
    "url": "${SITE_URL}/",
    "description": "Curadoria diária de ofertas, análises honestas e produtos úteis selecionados no Mercado Livre."
  }
  </script>
  <style>
    .cat-btn {
      background: #fff;
      color: #0f172a;
      border: 1px solid #cbd5e1;
      padding: 10px 16px;
      border-radius: 999px;
      font-size: 0.95rem;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.15s;
    }
    .cat-btn.ativo, .cat-btn:hover {
      background: #0f172a;
      color: #fff;
      border-color: #0f172a;
    }
  </style>
</head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f1f5f9;color:#1e293b;margin:0;padding:0;line-height:1.6;">
  <header style="background:#0f172a;color:#fff;padding:24px 20px;text-align:center;">
    <h1 style="margin:0;font-size:1.8rem;">🛒 Compra do Dia</h1>
    <p style="margin:6px 0 0 0;color:#cbd5e1;">Achados verificados, reviews práticos e ofertas reais do Mercado Livre</p>
  </header>
  <main style="max-width:780px;margin:28px auto;padding:0 16px;">
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:18px;margin-bottom:24px;text-align:center;">
      <p style="margin:0 0 12px 0;font-size:1.05rem;"><strong>🔔 Receba as ofertas verificadas direto no seu celular:</strong></p>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
        <a href="${LINK_CANAL_TELEGRAM}" target="_blank" rel="noopener" style="display:inline-block;background:#0284c7;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:700;font-size:1rem;">Entrar no Canal Telegram</a>
        ${botaoWhatsappTopo}
      </div>
    </div>

    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:20px;justify-content:center;">
      ${botoesFiltro}
    </div>

    <div id="lista-artigos">
      ${cardsHtml || "<p>Novas análises sendo publicadas em breve.</p>"}
    </div>
  </main>
  <footer style="text-align:center;padding:28px 16px;font-size:0.9rem;color:#475569;background:#e2e8f0;margin-top:40px;">
    <p style="margin:0 0 8px 0;"><strong>Compra do Dia</strong> • Programa de Afiliados Mercado Livre</p>
    <p style="margin:0;">
      <a href="/sobre.html" style="color:#0f172a;text-decoration:none;margin:0 8px;">Sobre Nós</a> |
      <a href="/afiliados.html" style="color:#0f172a;text-decoration:none;margin:0 8px;">Política de Afiliados</a> |
      <a href="/privacidade.html" style="color:#0f172a;text-decoration:none;margin:0 8px;">Política de Privacidade</a>
    </p>
  </footer>
  <script>
    function filtrar(categoria, btn) {
      document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('ativo'));
      btn.classList.add('ativo');
      document.querySelectorAll('#lista-artigos article').forEach(card => {
        if (categoria === 'todos' || card.getAttribute('data-categoria') === categoria) {
          card.style.display = 'block';
        } else {
          card.style.display = 'none';
        }
      });
    }
  </script>
</body>
</html>`;

  fs.writeFileSync(path.resolve("index.html"), indexHtml, "utf-8");

  // Atualizar sitemap.xml
  const hoje = new Date().toISOString().split("T")[0];
  const extrasSitemap = ["sobre.html", "afiliados.html", "privacidade.html"]
    .filter((f) => fs.existsSync(path.resolve(f)))
    .map((f) => `  <url><loc>${SITE_URL}/${f}</loc><lastmod>${hoje}</lastmod><priority>0.3</priority></url>`);

  const urlsSitemap = [
    `  <url><loc>${SITE_URL}/</loc><lastmod>${hoje}</lastmod><priority>1.0</priority></url>`,
    ...artigos.map(
      (art) => `  <url><loc>${SITE_URL}/artigos/${art.arquivo}</loc><lastmod>${art.mtime.toISOString().split("T")[0]}</lastmod><priority>0.8</priority></url>`
    ),
    ...extrasSitemap
  ].join("\n");

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlsSitemap}
</urlset>`;

  fs.writeFileSync(path.resolve("sitemap.xml"), sitemapXml, "utf-8");

  // Atualizar feed.xml (RSS para Pinterest Business e Google)
  const itensRss = artigos
    .slice(0, 30)
    .map((art) => {
      const url = `${SITE_URL}/artigos/${art.arquivo}`;
      return `    <item>
      <title>${escaparXml(art.titulo)}</title>
      <link>${url}</link>
      <guid>${url}</guid>
      <pubDate>${art.mtime.toUTCString()}</pubDate>
      <category>${escaparXml(art.cat)}</category>
      <description>${escaparXml(art.desc)}</description>
    </item>`;
    })
    .join("\n");

  const feedXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Compra do Dia - Achados e Análises Verificadas</title>
    <link>${SITE_URL}/</link>
    <description>Curadoria diária de ofertas, análises honestas e produtos úteis selecionados no Mercado Livre.</description>
    <language>pt-br</language>
    <atom:link href="${SITE_URL}/feed.xml" rel="self" type="application/rss+xml" />
${itensRss}
  </channel>
</rss>`;

  fs.writeFileSync(path.resolve("feed.xml"), feedXml, "utf-8");
  console.log(`🗺️ index.html, sitemap.xml e feed.xml atualizados (${artigos.length} artigos).`);
}

async function executarPublicacao() {
  console.log("🚀 Iniciando publicação de conteúdo e distribuição...");

  const filaAprovada = await buscarFilaAprovada();
  console.log(`📋 Total na fila aprovada: ${filaAprovada.length} | Limite por disparo: ${LIMITE_POSTS_POR_EXECUCAO}`);

  const filaParaPublicar = filaAprovada.slice(0, LIMITE_POSTS_POR_EXECUCAO);

  if (filaParaPublicar.length === 0) {
    console.log("ℹ️ Nenhum item PENDENTE com link na coluna G encontrado. Encerrando.");
    return;
  }

  if (!fs.existsSync(PASTA_ARTIGOS)) {
    fs.mkdirSync(PASTA_ARTIGOS, { recursive: true });
  }

  const hoje = new Date().toISOString().split("T")[0];
  let publicadosNestaExecucao = 0;

  for (const item of filaParaPublicar) {
    console.log(`✍️ Gerando artigo para: ${item.produto}...`);
    const conteudo = await gerarConteudoComGemini(item);
    const relacionadosHtml = gerarBlocoRelacionados(item.categoria, item.slug);

    const htmlFinal = gerarHtmlArtigo({
      titulo: conteudo.titulo,
      metaDescricao: conteudo.metaDescricao,
      categoria: item.categoria,
      produto: item.produto,
      precoMedio: item.preco_medio,
      linkAfiliado: item.link_afiliado_ml,
      conteudoHtml: `${conteudo.conteudoHtml}\n${relacionadosHtml}`,
      faq: conteudo.faq || [],
      dataPublicacao: hoje,
      linkCanalTelegram: LINK_CANAL_TELEGRAM,
      linkGrupoWhatsapp: LINK_GRUPO_WHATSAPP
    });

    const nomeArquivo = `${item.slug}.html`;
    fs.writeFileSync(path.join(PASTA_ARTIGOS, nomeArquivo), htmlFinal, "utf-8");

    const urlArtigo = `${SITE_URL}/artigos/${nomeArquivo}`;
    const precoFormatado = Number(item.preco_medio || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL"
    });

    const mensagemCanal = `🔥 <b>${item.produto}</b>\n\n${conteudo.chamadaTelegram}\n\n💰 <b>Faixa de preço:</b> ${precoFormatado}\n\n🛒 <a href="${item.link_afiliado_ml}">COMPRAR DIRETO NO MERCADO LIVRE</a>\n📖 <a href="${urlArtigo}">Ler análise completa no site</a>`;

    await enviarTelegram(TELEGRAM_CHANNEL_ID, mensagemCanal);
    await marcarComoPublicado(item.slug);
    publicadosNestaExecucao++;
  }

  atualizarIndexESitemap();

  const restantes = filaAprovada.length - publicadosNestaExecucao;
  if (publicadosNestaExecucao > 0 && TELEGRAM_CHAT_ID) {
    await enviarTelegram(
      TELEGRAM_CHAT_ID,
      `✅ <b>Publicação diária concluída!</b>\n\nPublicado: <b>${filaParaPublicar[0].produto}</b>\nRestam na fila aprovada: <b>${restantes} item(ns)</b>.`
    );
  }
}

executarPublicacao().catch((err) => {
  console.error("Erro na publicação:", err);
  process.exit(1);
});
