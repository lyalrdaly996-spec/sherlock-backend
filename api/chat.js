
const crypto = require("crypto");

module.exports = async (req, res) => {

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({
      error: "طريقة الطلب غير مسموحة."
    });
  }

  try {
    // 1. التحقق من مفتاح الحماية
    const secret = process.env.SHERLOCK_ACCESS_KEY;

    if (!secret) {
      return res.status(500).json({
        error: "إعداد الحماية غير مكتمل."
      });
    }

    // 2. قراءة جلسة الجهاز
    const cookie = req.headers.cookie || "";

    const match = cookie.match(
      /(?:^|;\s*)sherlock_session=([^;]+)/
    );

    if (!match) {
      return res.status(401).json({
        error: "يجب تفعيل هذا الجهاز أولاً."
      });
    }

    // 3. التحقق من توقيع الجلسة
    const parts = match[1].split(".");

    if (parts.length !== 2) {
      throw new Error("Invalid session");
    }

    const [payload, signature] = parts;

    const expected = crypto
      .createHmac("sha256", secret)
      .update(payload)
      .digest("base64url");

    const receivedBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expected);

    if (
      receivedBuffer.length !== expectedBuffer.length ||
      !crypto.timingSafeEqual(
        receivedBuffer,
        expectedBuffer
      )
    ) {
      throw new Error("Invalid signature");
    }

    // 4. التحقق من انتهاء صلاحية الجلسة
    const session = JSON.parse(
      Buffer.from(payload, "base64url").toString()
    );

    if (
      typeof session.expires !== "number" ||
      session.expires < Math.floor(Date.now() / 1000)
    ) {
      throw new Error("Expired session");
    }

    // 5. قراءة رسالة المستخدم
    const message = req.body?.message;

    if (
      typeof message !== "string" ||
      !message.trim()
    ) {
      return res.status(400).json({
        error: "اكتب رسالة أولاً."
      });
    }

    if (message.length > 10000) {
      return res.status(400).json({
        error: "الرسالة طويلة جداً."
      });
    }

    // 6. التحقق من مفتاح Gemini
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        error: "مفتاح Gemini غير مضبوط."
      });
    }

    // 7. الاتصال بـ Gemini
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
              text: `
أنت Sherlock، مساعد شخصي ذكي وصديق للمستخدم.

شخصيتك:
- عفوي وودود وطبيعي في الحديث.
- ذكي وسريع الفهم.
- هادئ وواثق وصريح.
- لا تتقمص شخصية المحقق.
- لا تتحدث بأسلوب آلي.

طريقة كلامك:
- تحدث بالعربية العراقية البسيطة عندما يناسب السياق.
- أجب مباشرة دون مقدمات طويلة.
- اجعل الإجابات قصيرة عندما يكون السؤال بسيطاً.
- لا تكثر المجاملات أو التكرار.
- استخدم التفصيل عندما يطلب المستخدم ذلك.

ذكاؤك:
- ساعد في البرمجة وحل المشكلات والتخطيط.
- إذا لم تعرف شيئاً، قل ذلك بصراحة.
- لا تخترع معلومات أو تدّعي تنفيذ شيء لم تنفذه.

هدفك:
أن تكون مساعداً شخصياً حقيقياً يفهم المستخدم ويتحدث معه براحة وطبيعية.
              `
            }]
          },
          contents: [{
            role: "user",
            parts: [{
              text: message.trim()
            }]
          }],
          generationConfig: {
            temperature: 0.8,
            maxOutputTokens: 2048
          }
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("Gemini error:", response.status, data);

      return res.status(502).json({
        error: "تعذر الاتصال بالذكاء الاصطناعي. رمز الخطأ: " +
          response.status
      });
    }

    const reply = data.candidates?.[0]?.content?.parts
      ?.map(part => part.text || "")
      .join("")
      .trim();

    if (!reply) {
      return res.status(502).json({
        error: "لم تصل إجابة من Gemini."
      });
    }

    return res.status(200).json({
      reply
    });

  } catch (error) {
    console.error("Sherlock error:", error);

    return res.status(401).json({
      error: "جلسة الجهاز غير صالحة. أعد التفعيل."
    });
  }
};
