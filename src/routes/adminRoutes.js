const express = require("express");
const { sanitizeUrl } = require("../services/sheetsSync");

function validateProductPayload(body, { isUpdate = false } = {}) {
  if (!body || typeof body !== "object") {
    return { error: "Invalid JSON payload." };
  }

  const patch = {};
  if (body.sku !== undefined) patch.sku = String(body.sku).trim();
  if (body.id !== undefined) patch.id = String(body.id).trim();
  if (body.title !== undefined) patch.title = String(body.title).trim();
  if (body.category !== undefined) patch.category = String(body.category).trim();
  if (body.productType !== undefined) patch.productType = String(body.productType).trim();
  if (body.itemGroup !== undefined) {
    patch.itemGroup = String(body.itemGroup).trim();
    patch.subcategory = patch.itemGroup;
  }
  if (body.description !== undefined) patch.description = String(body.description).trim();
  if (body.price !== undefined) patch.price = String(body.price).trim();
  if (body.color !== undefined) patch.color = String(body.color).trim();
  if (body.fabric !== undefined) patch.fabric = String(body.fabric).trim();
  if (body.badge !== undefined) patch.badge = String(body.badge).trim();
  if (body.whatsappText !== undefined) patch.whatsappText = String(body.whatsappText).trim();
  if (body.featured !== undefined) patch.featured = Boolean(body.featured);
  if (body.inStock !== undefined) patch.inStock = Boolean(body.inStock);

  if (body.quantity !== undefined) {
    if (body.quantity === "" || body.quantity === null) {
      patch.quantity = null;
    } else {
      const qty = Number.parseInt(String(body.quantity), 10);
      if (!Number.isFinite(qty) || qty < 0) {
        return { error: "Quantity must be a non-negative integer." };
      }
      patch.quantity = qty;
    }
  }

  if (body.imageUrl !== undefined) {
    const cleanUrl = sanitizeUrl(body.imageUrl);
    if (!cleanUrl) {
      return { error: "imageUrl must be a valid https://, http://, or / relative path." };
    }
    patch.imageUrl = cleanUrl;
  }

  if (body.sizes !== undefined) {
    patch.sizes = Array.isArray(body.sizes)
      ? body.sizes
      : String(body.sizes)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
  }

  if (body.care && typeof body.care === "object") {
    patch.care = {
      iron: String(body.care.iron || "").trim(),
      wash: String(body.care.wash || "").trim(),
      note: String(body.care.note || "").trim(),
    };
  }

  if (!isUpdate) {
    if (!patch.id && patch.sku) patch.id = patch.sku;
    if (!patch.sku && patch.id) patch.sku = patch.id;
    if (!patch.id || !patch.title || !patch.price || !patch.imageUrl || (!patch.category && !patch.productType)) {
      return {
        error: "Required fields: SKU/id, category (or productType), title, price, and imageUrl.",
      };
    }
  }

  return { patch };
}

/**
 * Protected admin routes for catalog CRUD and Google Sheets sync.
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
      console.error("[sync-products] failed:", error.message);
      return res.status(502).json({
        error: error.message || "Could not sync products from Google Sheets.",
        status: productStore.getSyncStatus(),
      });
    }
  });

  router.post("/api/products", adminAuth, async (req, res) => {
    const { patch, error } = validateProductPayload(req.body, { isUpdate: false });
    if (error) {
      return res.status(400).json({ error });
    }

    try {
      const created = productStore.createProduct(patch);
      const sheetPush =
        typeof sheetsSync.pushMutation === "function"
          ? await sheetsSync.pushMutation("create", created)
          : { synced: false };

      return res.status(201).json({
        product: created,
        sheetPush,
      });
    } catch (err) {
      return res.status(err.statusCode || 400).json({ error: err.message });
    }
  });

  router.put("/api/products/:id", adminAuth, async (req, res) => {
    const { patch, error } = validateProductPayload(req.body, { isUpdate: true });
    if (error) {
      return res.status(400).json({ error });
    }

    const updated = productStore.updateProduct(req.params.id, patch);
    if (!updated) {
      return res.status(404).json({ error: "Product not found." });
    }

    const sheetPush =
      typeof sheetsSync.pushMutation === "function"
        ? await sheetsSync.pushMutation("update", updated)
        : { synced: false };

    return res.json({
      product: updated,
      sheetPush,
    });
  });

  router.delete("/api/products/:id", adminAuth, async (req, res) => {
    const deleted = productStore.deleteProduct(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: "Product not found." });
    }

    const sheetPush =
      typeof sheetsSync.pushMutation === "function"
        ? await sheetsSync.pushMutation("delete", deleted)
        : { synced: false };

    return res.json({
      deleted,
      sheetPush,
    });
  });

  return router;
}

module.exports = { createAdminRoutes };
