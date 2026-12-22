
const crypto = require("crypto");

module.exports = (req, res) => {
  try {
    const secret = process.env.SHERLOCK_ACCESS_KEY;

    if (!secret) {
      return res.status(500).json({
        authenticated: false,
        error: "إعداد الحماية غير مكتمل."
      });
    }

    const cookie = req.headers.cookie || "";
    const match = cookie.match(
      /(?:^|;\s*)sherlock_session=([^;]+)/
    );

    if (!match) {
      return res.status(401).json({
        authenticated: false,
        error: "الجهاز غير مفعّل."
      });
    }

    const parts = match[1].split(".");

    if (parts.length !== 2) {
      throw new Error("Invalid session");
    }

    const [payload, signature] = parts;

    const expected = crypto
      .createHmac("sha256", secret)
      .update(payload)
      .digest("base64url");

    const a = Buffer.from(signature);
    const b = Buffer.from(expected);

    if (
      a.length !== b.length ||
      !crypto.timingSafeEqual(a, b)
    ) {
      throw new Error("Invalid signature");
    }

    const data = JSON.parse(
      Buffer.from(payload, "base64url").toString()
    );

    if (
      typeof data.expires !== "number" ||
      data.expires < Math.floor(Date.now() / 1000)
    ) {
      throw new Error("Expired session");
    }

    return res.status(200).json({
      authenticated: true,
      deviceActivated: true
    });

  } catch (error) {
    res.setHeader(
      "Set-Cookie",
      "sherlock_session=; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=0"
    );

    return res.status(401).json({
      authenticated: false,
      error: "التفعيل غير صالح. أعد تفعيل الجهاز."
    });
  }
};
