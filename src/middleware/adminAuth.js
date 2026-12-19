const crypto = require("crypto");

function sha256(value) {
  return crypto.createHash("sha256").update(String(value), "utf8").digest();
}

function safeEqual(a, b) {
  return crypto.timingSafeEqual(sha256(a), sha256(b));
}

function sendAuthChallenge(res) {
  res.set("WWW-Authenticate", 'Basic realm="Admin Area"');
  return res.status(401).send("Authentication required.");
}

/**
 * Create Basic Auth middleware with timing-safe comparison and full password support.
 * @param {{ user: string, pass: string }} adminConfig
 */
function createAdminAuth(adminConfig) {
  return function adminAuth(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Basic ")) {
      return sendAuthChallenge(res);
    }

    let decoded;
    try {
      decoded = Buffer.from(authHeader.slice(6).trim(), "base64").toString(
        "utf8",
      );
    } catch {
      return sendAuthChallenge(res);
    }

    const separatorIndex = decoded.indexOf(":");
    if (separatorIndex === -1) {
      return sendAuthChallenge(res);
    }

    const username = decoded.slice(0, separatorIndex);
    const password = decoded.slice(separatorIndex + 1);

    const userMatch = safeEqual(username, adminConfig.user);
    const passMatch = safeEqual(password, adminConfig.pass);

    if (userMatch && passMatch) {
      return next();
    }

    return sendAuthChallenge(res);
  };
}

module.exports = { createAdminAuth, safeEqual };
