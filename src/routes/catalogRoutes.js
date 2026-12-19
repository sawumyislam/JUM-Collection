const express = require("express");

function parseOptionalNumber(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return undefined;
  }
  const num = Number(raw);
  return Number.isFinite(num) ? num : undefined;
}

/**
 * Public catalog & storefront configuration routes.
 */
function createCatalogRoutes({ config, productStore }) {
  const router = express.Router();

  router.get("/api/config", (_req, res) => {
    res.json({
      ...config.publicConfig,
      categories: productStore.getCategories(),
    });
  });

  router.get("/api/products", (req, res) => {
    const filters = {
      category: req.query.category,
      itemGroup: req.query.itemGroup,
      subcategory: req.query.subcategory,
      productType: req.query.productType,
      featured: req.query.featured === "true" ? true : undefined,
      inStock: req.query.inStock === "true" ? true : undefined,
      q: req.query.q,
      minPrice: parseOptionalNumber(req.query.minPrice),
      maxPrice: parseOptionalNumber(req.query.maxPrice),
      sort: req.query.sort,
    };

    const products = productStore.getAllProducts(filters);
    res.json({
      products,
      total: products.length,
      categories: productStore.getCategories(),
    });
  });

  router.get("/api/products/:id", (req, res) => {
    const product = productStore.getProductById(req.params.id);
    if (!product) {
      return res.status(404).json({ error: "Product not found." });
    }
    return res.json({ product });
  });

  // Backwards-compatible endpoint while frontend migrates to /api/products
  router.get("/products.json", (_req, res) => {
    res.json(productStore.getAllProducts());
  });

  return router;
}

module.exports = { createCatalogRoutes };
