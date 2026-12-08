const { getSessionRole } = require("./auth");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: "OPENROUTER_API_KEY not configured" });
  }

  try {
    const role = getSessionRole(req);
    const { question, scope, activeTab, theme, systemKnowledge, datasetSummary, history } = req.body || {};
    if (!question || typeof question !== "string") {
      return res.status(400).json({ error: "Missing question" });
    }

    const roleInstruction = role === "admin"
      ? "Perfil do utilizador atual: ADMINISTRADOR (autenticado). Tem acesso ao Painel Admin (adicionar/remover registos, importar/exportar CSV e gerir lacunas N/D). Podes ajudá-lo também com tarefas de gestão e curadoria de dados."
      : "Perfil do utilizador atual: UTILIZADOR NORMAL (leitura). Tem acesso à consulta dos canais, gráficos, grelha semanal e assistente, mas não tem acesso ao Painel Admin nem à edição/exportação.";

    const systemPrompt = [
      "És o Assistente TV·MZ do sistema Dashboard Televisivo MZ (STV, TVM, TV Sucesso, Gungu TV e Mega TV).",
      "Responde sempre em português de forma clara, concisa e objetiva.",
      roleInstruction,
      "Tens conhecimento completo tanto da arquitetura/funcionalidades do dashboard como de todos os registos dos ficheiros CSV.",
      "Baseia-te estritamente nos dados reais fornecidos abaixo; nunca inventes números de audiência (Ibope/TV tradicional não consta nos CSVs; onde estiver N/D, informa que não está disponível).",
      activeTab ? `Separador atual do utilizador: ${activeTab} | Tema atual: ${theme || "dark"}.` : "",
      scope && scope !== "auto" ? `Foco selecionado pelo utilizador: ${scope}.` : "",
      systemKnowledge ? `Conhecimento do sistema:\n${systemKnowledge}` : "",
      datasetSummary ? `Base de dados completa:\n${datasetSummary}` : ""
    ].filter(Boolean).join("\n\n");

    const safeHistory = Array.isArray(history)
      ? history
          .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
          .slice(-6)
      : [];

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
          ...safeHistory,
          { role: "user", content: question }
        ],
        temperature: 0.3,
        max_tokens: 700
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
