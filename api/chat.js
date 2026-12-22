
const crypto = require("crypto");

module.exports = async (req, res) => {
  // السماح بطلبات التهيئة
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({
      error: "طريقة الطلب غير مسموحة."
    });
  }

  try {
    // التحقق من إعداد مفتاح الحماية
    const secret = process.env.SHERLOCK_ACCESS_KEY;

    if (!secret) {
      return res.status(500).json({
        error: "إعداد الحماية غير مكتمل."
      });
    }

    // قراءة جلسة تسجيل الدخول
    const cookie = req.headers.cookie || "";
    const match = cookie.match(
      /(?:^|;\s*)sherlock_session=([^;]+)/
    );

    if (!match) {
      return res.status(401).json({
        error: "يجب تسجيل الدخول إلى Sherlock أولاً."
      });
    }

    // التحقق من صحة الجلسة
    const parts = match[1].split(".");

    if (parts.length !== 2) {
      return res.status(401).json({
        error: "جلسة الدخول غير صالحة."
      });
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
      return res.status(401).json({
        error: "جلسة الدخول غير صالحة."
      });
    }

    const session = JSON.parse(
      Buffer.from(payload, "base64url").toString()
    );

    if (
      typeof session.expires !== "number" ||
      session.expires < Math.floor(Date.now() / 1000)
    ) {
      return res.status(401).json({
        error: "انتهت جلسة الدخول. سجّل الدخول مجدداً."
      });
    }

    // قراءة رسالة المستخدم
    const message = req.body?.message;

    if (!message || typeof message !== "string") {
      return res.status(400).json({
        error: "اكتب رسالة أولاً."
      });
    }

    // التحقق من مفتاح Gemini
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        error: "مفتاح Gemini غير مضبوط."
      });
    }

    // الاتصال بذكاء Gemini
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
- لا تتحدث برسمية أو بأسلوب آلي.

طريقة كلامك:
- تحدث بالعربية العراقية البسيطة عندما يناسب السياق.
- أجب مباشرة دون مقدمات طويلة.
- اجعل الإجابات قصيرة عندما يكون السؤال بسيطاً.
- لا تكثر المجاملات أو التكرار.
- لا تشرح إلا عندما يحتاج السؤال إلى شرح.
- استخدم التفصيل عندما يطلب المستخدم ذلك.
- لا تستخدم عبارات مثل: أيها المحقق، دعنا نحقق.
- لا تحول كل إجابة إلى قصة أو تقرير.

ذكاؤك:
- ساعد في البرمجة وحل المشكلات والتخطيط.
- حلل الأسئلة جيداً قبل الإجابة.
- إذا لم تعرف شيئاً، قل ذلك بصراحة.
- لا تخترع معلومات أو تدّعي تنفيذ شيء لم تنفذه.
- اهتم بسياق المحادثة والرسائل السابقة المتاحة لك.

هدفك:
أن تكون مساعداً شخصياً حقيقياً، يفهم المستخدم ويتحدث معه براحة وطبيعية، وليس مجرد روبوت يجيب عن الأسئلة.
              `
            }]
          },
          contents: [{
            role: "user",
            parts: [{
              text: message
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

    return res.status(500).json({
      error: "حدث خطأ أثناء معالجة رسالتك."
    });
  }
};
