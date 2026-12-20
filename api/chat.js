
module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "استخدم POST" });
  }

  try {
    const message = req.body?.message;

    if (!message || typeof message !== "string") {
      return res.status(400).json({
        error: "لم تصل رسالة نصية صحيحة."
      });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        error: "مفتاح Gemini غير مضبوط في الخادم."
      });
    }

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": process.env.GEMINI_API_KEY
        },
        body: JSON.stringify({
          system_instruction: {
            parts: [{
              text: `أنت Sherlock، مساعد شخصي ذكي مستقل الشخصية.
تحدث بلغة المستخدم، واجعل العربية لغتك الافتراضية.
كن ودوداً وواضحاً وصريحاً.
افهم السؤال قبل الإجابة ولا تكرر كلام المستخدم بدلاً من الإجابة.
ساعد في البرمجة وتحليل المشكلات والتخطيط.
إذا لم تعرف الإجابة، قل ذلك بوضوح.
قدم إجابات مفيدة ومنظمة دون إطالة غير ضرورية.`
            }]
          },
          contents: [{
            role: "user",
            parts: [{ text: message }]
          }],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 2048
          }
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("Gemini error:", response.status, data);
      return res.status(502).json({
        error: "تعذر الحصول على إجابة من Gemini. رمز الخطأ: " + response.status
      });
    }

    const reply = data.candidates?.[0]?.content?.parts
      ?.map(part => part.text || "")
      .join("")
      .trim();

    if (!reply) {
      return res.status(502).json({
        error: "لم يُرجع Gemini إجابة نصية."
      });
    }

    return res.status(200).json({ reply });

  } catch (error) {
    console.error("Sherlock server error:", error);
    return res.status(500).json({
      error: "حدث خطأ أثناء معالجة الرسالة."
    });
  }
};
