const express = require("express");
const { createAdminAuth } = require("./middleware/adminAuth");
const { createCatalogRoutes } = require("./routes/catalogRoutes");
const { createAdminRoutes } = require("./routes/adminRoutes");

/**
 * Create the configured Express application without binding a network port.
 */
function createApp({ config, productStore, sheetsSync }) {
  const app = express();
  app.disable("x-powered-by");

  const adminAuth = createAdminAuth(config.admin);

  app.use((req, res, next) => {
    const normalizedPath = req.path.replace(/\/+$/, "") || "/";
    if (normalizedPath === "/admin.html" || normalizedPath === "/admin") {
      return adminAuth(req, res, next);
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
  app.use(express.static(config.paths.publicDir));

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

  return app;
}

module.exports = { createApp };
