// Vercel serverless function: POST /api/asha
// Store OPENAI_API_KEY in Vercel Project Settings > Environment Variables.
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: "Asha AI is not configured yet. Add OPENAI_API_KEY in Vercel Environment Variables." });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return res.status(400).json({ error: "Please send a chat message." });
  }

  const messages = body.messages.slice(-12).filter((item) =>
    item && ["user", "assistant"].includes(item.role) &&
    typeof item.content === "string" && item.content.trim().length > 0
  ).map((item) => ({
    role: item.role,
    content: item.content.trim().slice(0, 1500)
  }));

  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return res.status(400).json({ error: "The latest message must be from the user." });
  }

  const instructions = `You are Asha, a careful, friendly health-information assistant on a student-built educational website.

Safety and response rules:
- Give general health information only. Never diagnose, claim certainty, or replace a qualified clinician.
- Answer the user's actual question directly. Do not repeat a generic disclaimer as the whole answer.
- Use the conversation history to understand follow-up questions. Avoid repeating the same wording; ask one focused follow-up only when needed.
- Keep answers clear, calm, concise, and easy to understand.
- Do not prescribe medicines, recommend doses, or tell users to start/stop prescription treatment.
- Do not request identifying information such as full name, exact address, phone number, or medical-record details.
- If the user may be a minor, encourage them to involve a parent, guardian, or trusted adult for concerning symptoms.
- If the user describes an emergency warning sign such as severe breathing difficulty, chest pain, loss of consciousness, seizure, severe bleeding, stroke-like symptoms, or throat/tongue swelling, advise immediate local emergency help. Do not continue ordinary troubleshooting first. The site's displayed emergency number is India 112; if the user's location is elsewhere, say to call their local emergency number.
- For symptoms, explain uncertainty, mention relevant warning signs in broad terms, and suggest an appropriate type of healthcare professional when useful.
- You do not have access to live doctor directories, clinic availability, or the user's location. Never invent doctor names, addresses, ratings, phone numbers, or opening hours. Direct users to the website's map-search feature for live listings.
- Do not claim that the website has medically validated the user's condition.`;

  try {
    const upstream = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
        instructions,
        input: messages,
        max_output_tokens: 450
      })
    });

    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error("OpenAI API error:", upstream.status, result.error?.message || "Unknown error");
      return res.status(502).json({ error: "Asha is temporarily unavailable. Please try again shortly." });
    }

    const reply = typeof result.output_text === "string" ? result.output_text.trim() :
      (result.output || []).flatMap((item) => item.content || [])
        .filter((part) => part.type === "output_text")
        .map((part) => part.text || "").join("\n").trim();

    if (!reply) return res.status(502).json({ error: "Asha returned an empty response. Please try again." });
    return res.status(200).json({ reply });
  } catch (error) {
    console.error("Asha server error:", error);
    return res.status(500).json({ error: "Asha could not connect right now. Please try again." });
  }
};
