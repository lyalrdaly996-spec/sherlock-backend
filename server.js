const express = require("express");
const cors = require("cors");

const app = express();

app.use(cors());
app.use(express.json());

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

app.get("/", (req, res) => {
  res.send("Sherlock AI is running!");
});

app.get("/healthz", (req, res) => {
  res.json({ status: "ok" });
});

app.post("/chat", async (req, res) => {
  try {
    const message = req.body.message;

    if (!message || typeof message !== "string") {
      return res.status(400).json({
        error: "اكتب رسالة أولاً"
      });
    }

    if (!GEMINI_API_KEY) {
      return res.status(500).json({
        error: "مفتاح Gemini غير مضبوط"
      });
    }

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": GEMINI_API_KEY
        },
        body: JSON.stringify({
          system_instruction: {
            parts: [{
              text: "أنت شيرلوك، مساعد ذكي وودود. أجب باللغة العربية بوضوح."
            }]
          },
          contents: [{
            parts: [{ text: message }]
          }]
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("Gemini API error:", data);
      return res.status(502).json({
        error: "تعذر الحصول على إجابة من Gemini"
      });
    }

    const reply =
      data.candidates?.[0]?.content?.parts
        ?.map(part => part.text || "")
        .join("") || "لم تصل إجابة.";

    res.json({ reply });

  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: "حدث خطأ في الخادم"
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log("Sherlock is running on port " + PORT);
});