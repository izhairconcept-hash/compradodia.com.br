export function gerarHtmlArtigo(dados) {
  const {
    titulo,
    metaDescricao,
    categoria,
    produto,
    precoMedio,
    linkAfiliado,
    conteudoHtml,
    faq = [],
    dataPublicacao = new Date().toISOString().split("T")[0],
    linkCanalTelegram = "https://t.me/compradodiaoficial",
    linkGrupoWhatsapp = ""
  } = dados;

  const precoNumero = Number(precoMedio || 0);
  const precoFormatado = precoNumero.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });

  const dataFormatadaBr = dataPublicacao.includes("-")
    ? dataPublicacao.split("-").reverse().join("/")
    : dataPublicacao;

  const faqHtml = faq.length
    ? `
      <section class="faq-box" style="margin-top: 32px; padding: 24px; background: #f8fafc; border-radius: 12px; border: 1px solid #e2e8f0;">
        <h2 style="font-size: 1.4rem; margin-top: 0; margin-bottom: 16px; color: #0f172a;">Perguntas Frequentes</h2>
        ${faq
          .map(
            (item) => `
          <details style="margin-bottom: 12px; padding-bottom: 12px; border-bottom: 1px solid #e2e8f0;" open>
            <summary style="font-weight: 700; font-size: 1.1rem; cursor: pointer; color: #1e293b;">${item.pergunta}</summary>
            <p style="margin-top: 8px; margin-bottom: 0; font-size: 1.05rem; line-height: 1.6; color: #334155;">${item.resposta}</p>
          </details>
        `
          )
          .join("")}
      </section>
    `
    : "";

  const schemas = [
    {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: titulo,
      description: metaDescricao,
      datePublished: dataPublicacao,
      dateModified: dataPublicacao,
      author: {
        "@type": "Organization",
        name: "Compra do Dia"
      },
      publisher: {
        "@type": "Organization",
        name: "Compra do Dia",
        url: "https://compradodia.com.br"
      }
    }
  ];

  if (produto) {
    schemas.push({
      "@context": "https://schema.org",
      "@type": "Product",
      name: produto,
      description: metaDescricao,
      category: categoria || "Utilidades",
      ...(precoNumero > 0 && {
        offers: {
          "@type": "Offer",
          priceCurrency: "BRL",
          price: precoNumero.toFixed(2),
          availability: "https://schema.org/InStock",
          url: linkAfiliado
        }
      })
    });
  }

  if (faq.length > 0) {
    schemas.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faq.map((item) => ({
        "@type": "Question",
        name: item.pergunta,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.resposta
        }
      }))
    });
  }

  const schemaJson = JSON.stringify(schemas);

  const botaoWhatsappHtml = linkGrupoWhatsapp
    ? `<a href="${linkGrupoWhatsapp}" target="_blank" rel="noopener" class="btn-wpp">Entrar no Grupo WhatsApp</a>`
    : "";

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${titulo} | Compra do Dia</title>
  <meta name="description" content="${metaDescricao}">
  <meta name="robots" content="index, follow">
  <script type="application/ld+json">${schemaJson}</script>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background-color: #f1f5f9;
      color: #1e293b;
      margin: 0;
      padding: 0;
      line-height: 1.7;
      font-size: 18px;
    }
    header {
      background: #0f172a;
      color: #ffffff;
      padding: 18px 20px;
      text-align: center;
    }
    header a {
      color: #ffffff;
      text-decoration: none;
      font-size: 1.4rem;
      font-weight: 800;
    }
    .container {
      max-width: 780px;
      margin: 24px auto;
      background: #ffffff;
      padding: 28px 24px;
      border-radius: 14px;
      box-shadow: 0 4px 16px rgba(15, 23, 42, 0.06);
    }
    .breadcrumb {
      font-size: 0.9rem;
      color: #64748b;
      margin-bottom: 14px;
    }
    .breadcrumb a {
      color: #0369a1;
      text-decoration: none;
      font-weight: 600;
    }
    .badge {
      display: inline-block;
      background: #e0f2fe;
      color: #0369a1;
      font-weight: 700;
      font-size: 0.85rem;
      padding: 4px 12px;
      border-radius: 999px;
      margin-bottom: 12px;
    }
    h1 {
      font-size: 1.85rem;
      line-height: 1.25;
      color: #0f172a;
      margin: 0 0 14px 0;
    }
    .meta {
      font-size: 0.9rem;
      color: #64748b;
      margin-bottom: 24px;
    }
    .cta-box {
      background: #fffbeb;
      border: 2px solid #f59e0b;
      border-radius: 12px;
      padding: 22px;
      margin: 26px 0;
      text-align: center;
    }
    .cta-preco {
      font-size: 1.25rem;
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 14px;
    }
    .btn-ml {
      display: inline-block;
      background: #ffe600;
      color: #0f172a;
      font-weight: 800;
      font-size: 1.15rem;
      padding: 16px 28px;
      border-radius: 10px;
      text-decoration: none;
      border: 1px solid #eab308;
      box-shadow: 0 3px 8px rgba(0, 0, 0, 0.12);
    }
    .btn-ml:hover {
      background: #facc15;
    }
    .selo-seguro {
      margin-top: 12px;
      font-size: 0.88rem;
      color: #475569;
    }
    .telegram-box {
      margin-top: 34px;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      border-radius: 12px;
      padding: 22px 18px;
      text-align: center;
    }
    .botoes-comunidade {
      display: flex;
      gap: 10px;
      justify-content: center;
      flex-wrap: wrap;
      margin-top: 12px;
    }
    .btn-tg {
      display: inline-block;
      background: #0284c7;
      color: #ffffff;
      font-weight: 700;
      font-size: 1rem;
      padding: 13px 22px;
      border-radius: 8px;
      text-decoration: none;
    }
    .btn-wpp {
      display: inline-block;
      background: #16a34a;
      color: #ffffff;
      font-weight: 700;
      font-size: 1rem;
      padding: 13px 22px;
      border-radius: 8px;
      text-decoration: none;
    }
    footer {
      text-align: center;
      padding: 28px 16px;
      font-size: 0.9rem;
      color: #475569;
      background: #e2e8f0;
      margin-top: 40px;
    }
    footer a {
      color: #0f172a;
      text-decoration: none;
      margin: 0 8px;
    }
  </style>
</head>
<body>
  <header>
    <a href="https://compradodia.com.br">🛒 Compra do Dia</a>
  </header>

  <main class="container">
    <nav class="breadcrumb">
      <a href="/">Início</a> › <span>${categoria || "Achados Verificados"}</span>
    </nav>

    <span class="badge">${categoria || "Achados Verificados"}</span>
    <h1>${titulo}</h1>
    <div class="meta">Verificado em ${dataFormatadaBr} • Curadoria Oficial Compra do Dia</div>

    <div class="cta-box">
      <div class="cta-preco">${produto} • Faixa de ${precoFormatado}</div>
      <a href="${linkAfiliado}" target="_blank" rel="nofollow sponsored noopener" class="btn-ml">
        👉 Ver Oferta no Mercado Livre
      </a>
      <div class="selo-seguro">🔒 Compra 100% segura diretamente no site oficial do Mercado Livre</div>
    </div>

    <article>
      ${conteudoHtml}
    </article>

    <div class="cta-box">
      <div class="cta-preco">Garanta o melhor preço com entrega rápida</div>
      <a href="${linkAfiliado}" target="_blank" rel="nofollow sponsored noopener" class="btn-ml">
        🛒 Conferir Disponibilidade no Mercado Livre
      </a>
      <div class="selo-seguro">🔒 Entrega garantida e compra protegida pelo Mercado Livre</div>
    </div>

    ${faqHtml}

    <div class="telegram-box">
      <strong>🔔 Quer receber ofertas selecionadas todos os dias no seu celular?</strong><br>
      Entre gratuitamente nos nossos grupos oficiais e receba alertas diários:
      <div class="botoes-comunidade">
        <a href="${linkCanalTelegram}" target="_blank" rel="noopener" class="btn-tg">
          Entrar no Canal Telegram
        </a>
        ${botaoWhatsappHtml}
      </div>
    </div>
  </main>

  <footer>
    <p style="margin:0 0 8px 0;"><strong>Compra do Dia</strong> • Participamos do Programa de Afiliados do Mercado Livre. Os preços e condições podem sofrer alteração sem aviso prévio.</p>
    <p style="margin:0;">
      <a href="/sobre.html">Sobre Nós</a> |
      <a href="/afiliados.html">Política de Afiliados</a> |
      <a href="/privacidade.html">Política de Privacidade</a>
    </p>
  </footer>
</body>
</html>`;
}

export default gerarHtmlArtigo;
