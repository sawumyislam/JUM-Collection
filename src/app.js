const express = require("express");
const { createAdminAuth } = require("./middleware/adminAuth");
const { createCatalogRoutes } = require("./routes/catalogRoutes");
const { createAdminRoutes } = require("./routes/adminRoutes");

function securityHeaders(_req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  next();
}

/**
 * Create the configured Express application without binding a network port.
 */
function createApp({ config, productStore, sheetsSync }) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(securityHeaders);
  app.use(express.json({ limit: "256kb" }));

  // Public health check for container orchestrators and reverse proxies
  app.get(["/health", "/api/health"], (_req, res) => {
    const syncStatus = productStore.getSyncStatus();
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      environment: config.nodeEnv,
      productsCount: syncStatus.count,
      lastSyncedAt: syncStatus.lastSyncedAt,
      uptimeSeconds: Math.floor(process.uptime()),
    });
  });

  const adminAuth = createAdminAuth(config.admin);

  app.use((req, res, next) => {
    const normalizedPath = req.path.replace(/\/+$/, "") || "/";
    if (normalizedPath.endsWith("/package.json")) {
      return res.status(404).send("Not found.");
    }
    if (normalizedPath === "/admin.html" || normalizedPath === "/admin") {
      res.setHeader("Cache-Control", "no-store");
      return adminAuth(req, res, next);
    }
    if (normalizedPath.startsWith("/api/")) {
      res.setHeader("Cache-Control", "no-store");
    }
    return next();
  });

  app.get("/admin", (_req, res) => {
    res.redirect(302, "/admin.html");
  });
  app.get("/dress.html", (_req, res) => {
    res.redirect(301, "/dresses.html");
  });
  app.get("/bag.html", (_req, res) => {
    res.redirect(301, "/bags.html");
  });

  app.use(createCatalogRoutes({ config, productStore }));
  app.use(createAdminRoutes({ adminAuth, sheetsSync, productStore }));

  // Serve ONLY public/ so server code, data/, and scripts are never exposed.
  // Use no-cache so browsers revalidate via ETag and never stick on stale JS/CSS across deploys.
  app.use(
    express.static(config.paths.publicDir, {
      extensions: ["html"],
      etag: true,
      maxAge: 0,
      setHeaders: (res) => {
        res.setHeader("Cache-Control", "no-cache");
      },
    }),
  );

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

  app.use((_req, res) => {
    res.status(404).send("Page not found.");
  });

  // Safe JSON parse & unexpected error handler without leaking stack traces
  app.use((err, req, res, _next) => {
    if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
      return res.status(400).json({ error: "Malformed JSON request body." });
    }
    if (!config.isProduction) {
      console.error(err);
    }
    if (req.path.startsWith("/api/")) {
      return res.status(500).json({ error: "Internal server error." });
    }
    return res.status(500).send("Internal server error.");
  });

  return app;
}

module.exports = { createApp };
