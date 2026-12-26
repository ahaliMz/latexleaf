// Live LLM Service for Latexleaf AI Compositor (Gemini & OpenAI)
// Uses Node.js built-in fetch - zero external dependencies.

const SYSTEM_INSTRUCTIONS = {
  humanize: `You are an academic LaTeX copyeditor. Rewrite the given LaTeX passage to sound natural, clear, and authored by a human researcher.
Rules:
- Preserve ALL facts, numbers, LaTeX commands, equations, \\label{}, \\ref{}, and \\cite{} keys untouched.
- Remove repetitive AI stock phrases ("delves into", "in the realm of", "plays a crucial role", "it is important to note", "a testament to").
- Vary sentence length naturally.
- Return ONLY the revised LaTeX text, with no markdown fences or commentary.`,

  rephrase: `You are an academic LaTeX editor. Polish the given LaTeX passage into concise, formal, publication-grade scholarly prose.
Rules:
- Preserve all LaTeX commands, math, \\label{}, \\ref{}, and \\cite{} keys verbatim.
- Do not invent new citations or data.
- Return ONLY the revised LaTeX text, with no markdown fences.`,

  equation: `Convert or format the given text/math expression into clean, valid LaTeX equation environment(s) using amsmath (\\begin{equation} or \\begin{align}) with a sensible \\label{eq:...}. Return ONLY the LaTeX code without markdown fences.`,

  table: `Convert the given data or description into a clean, publication-grade LaTeX table using \\begin{table}[htbp], \\centering, \\caption{}, \\label{}, and booktabs (\\toprule, \\midrule, \\bottomrule). Do NOT invent fake accuracy metrics if data rows are missing; use clear placeholder cells like [value] where needed. Return ONLY the LaTeX code without markdown fences.`,

  bubt_align: `Refine the given LaTeX thesis passage to align with BUBT & BAETE Outcome-Based Education (OBE) academic standards (clear Problem Statement, Objectives, Complex Engineering Problems (WP), Program Outcomes (POs) alignment where relevant), preserving all existing LaTeX syntax and citations. Return ONLY the revised LaTeX text without markdown fences.`,

  custom: `You are a LaTeX-aware academic assistant. Follow the user's instruction accurately using the provided LaTeX selection/context.
Rules:
- Emit valid LaTeX, never Markdown.
- Never invent fake citations; if a citation is needed, write \\cite{TODO:key}.
- Return ONLY the LaTeX output to review in a diff viewer, without markdown fences.`
};

function stripCodeFences(text) {
  return String(text || '')
    .trim()
    .replace(/^```(?:latex|tex)?\s*\n?/i, '')
    .replace(/\n?```\s*$/i, '')
    .trim();
}

export async function runAiCompose({ action = 'custom', text = '', customPrompt = '', provider = 'gemini', apiKey = '', model = '' }) {
  const resolvedProvider = (provider || process.env.AI_PROVIDER || 'gemini').toLowerCase();
  const resolvedKey = (apiKey || (resolvedProvider === 'openai' ? process.env.OPENAI_API_KEY : process.env.GEMINI_API_KEY) || '').trim();

  if (!resolvedKey) {
    return {
      success: false,
      needsApiKey: true,
      message: `No ${resolvedProvider === 'openai' ? 'OpenAI' : 'Gemini'} API key configured. Open AI Settings in the drawer to add your API key.`
    };
  }

  const systemPrompt = SYSTEM_INSTRUCTIONS[action] || SYSTEM_INSTRUCTIONS.custom;
  const userMessage = customPrompt
    ? `Instruction: ${customPrompt}\n\nSelected LaTeX:\n${text}`
    : `Input LaTeX:\n${text}`;

  if (resolvedProvider === 'openai') {
    const chosenModel = model || 'gpt-4o-mini';
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${resolvedKey}`
      },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        model: chosenModel,
        temperature: 0.35,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMessage }
        ]
      })
    });

    const data = await resp.json();
    if (!resp.ok) {
      return { success: false, message: data.error?.message || `OpenAI API error (${resp.status})` };
    }
    const output = stripCodeFences(data.choices?.[0]?.message?.content || '');
    return { success: true, output, provider: 'openai', model: chosenModel };
  }

  // Gemini API (default)
  const chosenModel = model || 'gemini-2.5-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent?key=${encodeURIComponent(resolvedKey)}`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userMessage }] }],
      generationConfig: { temperature: 0.35 }
    })
  });

  const data = await resp.json();
  if (!resp.ok) {
    return { success: false, message: data.error?.message || `Gemini API error (${resp.status})` };
  }
  const output = stripCodeFences(data.candidates?.[0]?.content?.parts?.map(p => p.text).join('') || '');
  return { success: true, output, provider: 'gemini', model: chosenModel };
}
