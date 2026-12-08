const express = require("express");

/**
 * Protected admin routes for triggering and inspecting catalog syncs.
 */
function createAdminRoutes({ adminAuth, sheetsSync, productStore }) {
  const router = express.Router();

  router.get("/api/sync-status", adminAuth, (_req, res) => {
    res.json(productStore.getSyncStatus());
  });

  router.post("/api/sync-products", adminAuth, async (_req, res) => {
    try {
      const { count, warnings } = await sheetsSync.sync();
      const warningNote = warnings.length
        ? ` (${warnings.length} row warning(s))`
        : "";
      return res.json({
        success: true,
        count,
        warnings,
        status: productStore.getSyncStatus(),
        message: `${count} product(s) synced from Google Sheets${warningNote}.`,
      });
    } catch (error) {
      return res.status(502).json({
        error: error.message || "Could not sync products from Google Sheets.",
        status: productStore.getSyncStatus(),
      });
    }
  });

  return router;
}

module.exports = { createAdminRoutes };
