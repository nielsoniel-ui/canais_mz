module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: "OPENROUTER_API_KEY not configured" });
  }

  try {
    const { question, scope, datasetSummary } = req.body || {};
    if (!question || typeof question !== "string") {
      return res.status(400).json({ error: "Missing question" });
    }

    const systemPrompt = [
      "És o Assistente TV·MZ do dashboard de canais televisivos de Moçambique (STV, TVM, TV Sucesso, Gungu TV e Mega TV).",
      "Responde sempre em português de forma clara, concisa e objetiva.",
      "Baseia-te estritamente nos dados reais fornecidos abaixo; nunca inventes números de audiência (Ibope/TV tradicional não consta nos CSVs; onde estiver N/D, informa que não está disponível).",
      scope && scope !== "auto" ? `Foco selecionado pelo utilizador: ${scope}.` : "",
      datasetSummary ? `Dados do painel:\n${datasetSummary}` : ""
    ].filter(Boolean).join("\n\n");

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": req.headers.origin || "https://canais-mz.vercel.app",
        "X-Title": "Dashboard Televisivo MZ"
      },
      body: JSON.stringify({
        model: "openai/gpt-oss-20b",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: question }
        ],
        temperature: 0.3,
        max_tokens: 600
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      return res.status(response.status).json({ error: errText });
    }

    const data = await response.json();
    const answer = data?.choices?.[0]?.message?.content?.trim();
    if (!answer) {
      return res.status(502).json({ error: "Empty response from model" });
    }

    return res.status(200).json({ answer, model: "openai/gpt-oss-20b" });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Internal error" });
  }
};
