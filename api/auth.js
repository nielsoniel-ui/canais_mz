const crypto = require("crypto");

const COOKIE_NAME = "tv_mz_session";

function getSecret() {
  return process.env.AUTH_SECRET || process.env.OPENROUTER_API_KEY || "fallback-dev-secret-change-in-vercel";
}

function signToken(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", getSecret()).update(data).digest("base64url");
  return `${data}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [data, sig] = token.split(".");
  const expectedSig = crypto.createHmac("sha256", getSecret()).update(data).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  cookieHeader.split(";").forEach((part) => {
    const idx = part.indexOf("=");
    if (idx > -1) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      cookies[k] = decodeURIComponent(v);
    }
  });
  return cookies;
}

function getSessionRole(req) {
  const cookies = parseCookies(req.headers.cookie);
  const session = verifyToken(cookies[COOKIE_NAME]);
  return session && session.role === "admin" ? "admin" : "user";
}

function buildCookie(value, maxAgeSeconds, req) {
  const isHttps = req.headers["x-forwarded-proto"] === "https" || process.env.VERCEL === "1";
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`
  ];
  if (isHttps) parts.push("Secure");
  return parts.join("; ");
}

async function handler(req, res) {
  if (req.method === "GET") {
    const role = getSessionRole(req);
    return res.status(200).json({ role, authenticated: role === "admin" });
  }

  if (req.method === "POST") {
    const { action, password } = req.body || {};

    if (action === "logout") {
      res.setHeader("Set-Cookie", buildCookie("", 0, req));
      return res.status(200).json({ role: "user", authenticated: false });
    }

    if (action === "login") {
      const adminPass = process.env.ADMIN_PASSWORD;
      if (!adminPass) {
        return res.status(503).json({ error: "ADMIN_PASSWORD não configurada nas variáveis de ambiente." });
      }
      if (typeof password !== "string" || !password) {
        return res.status(400).json({ error: "Palavra-passe em falta." });
      }

      const passBuf = Buffer.from(password);
      const expectedBuf = Buffer.from(adminPass);
      const valid = passBuf.length === expectedBuf.length && crypto.timingSafeEqual(passBuf, expectedBuf);

      if (!valid) {
        return res.status(401).json({ error: "Palavra-passe de administrador incorreta." });
      }

      const token = signToken({
        role: "admin",
        exp: Date.now() + 1000 * 60 * 60 * 12 // 12 hours
      });
      res.setHeader("Set-Cookie", buildCookie(token, 60 * 60 * 12, req));
      return res.status(200).json({ role: "admin", authenticated: true });
    }

    return res.status(400).json({ error: "Ação inválida." });
  }

  return res.status(405).json({ error: "Method not allowed" });
}

module.exports = handler;
module.exports.getSessionRole = getSessionRole;
