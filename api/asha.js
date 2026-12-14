
// Vercel serverless function: POST /api/asha
// Required Environment Variable: GEMINI_API_KEY

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return res.status(503).json({
      error: "Asha AI is not configured. Add GEMINI_API_KEY in Vercel."
    });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return res.status(400).json({
      error: "Please send a chat message."
    });
  }

  const messages = body.messages
    .slice(-12)
    .filter(item =>
      item &&
      ["user", "assistant"].includes(item.role) &&
      typeof item.content === "string" &&
      item.content.trim().length > 0
    )
    .map(item => ({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: item.content.trim().slice(0, 1500) }]
    }));

  if (
    !messages.length ||
    messages[messages.length - 1].role !== "user"
  ) {
    return res.status(400).json({
      error: "The latest message must be from the user."
    });
  }

  const systemInstruction = `
You are Asha, a friendly health-information assistant.

Rules:
- Provide general health information, not diagnoses.
- Answer the user's actual question directly.
- Use conversation history to understand follow-up questions.
- Avoid repetitive and generic answers.
- Keep responses simple, clear and concise.
- Never prescribe medicines or recommend medication doses.
- Never tell users to start or stop prescription medicines.
- Encourage minors to involve a parent, guardian or trusted adult for concerning symptoms.
- For emergencies such as severe breathing difficulty, chest pain, unconsciousness, seizures, severe bleeding or stroke-like symptoms, advise immediate local emergency help.
- In India, the emergency number is 112.
- Explain uncertainty when discussing symptoms.
- Never invent doctor names, addresses, ratings, phone numbers or opening hours.
- You do not have access to live doctor directories or the user's location.
- Never claim to provide a confirmed medical diagnosis.
`;

  try {
    const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";

    const endpoint =
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "x-goog-api-key": apiKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }]
        },
        contents: messages,
        generationConfig: {
          maxOutputTokens: 450
        }
      })
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      console.error(
        "Gemini API error:",
        response.status,
        result.error?.message || "Unknown error"
      );

      if (response.status === 429) {
        return res.status(503).json({
          error: "Asha is temporarily busy or the API usage limit has been reached. Try again later."
        });
      }

      return res.status(502).json({
        error: "Asha is temporarily unavailable. Please try again."
      });
    }

    const reply = (result.candidates || [])
      .flatMap(candidate => candidate.content?.parts || [])
      .filter(part => typeof part.text === "string")
      .map(part => part.text)
      .join("\n")
      .trim();

    if (!reply) {
      return res.status(502).json({
        error: "Asha returned an empty response. Please try again."
      });
    }

    return res.status(200).json({ reply });

  } catch (error) {
    console.error("Asha server error:", error);

    return res.status(500).json({
      error: "Asha could not connect right now. Please try again."
    });
  }
};
