const fs = require("fs");
const fsp = require("fs").promises;
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

const CATEGORY_ALIASES = new Map([
  ["dress", { slug: "dresses", label: "Dress" }],
  ["dresses", { slug: "dresses", label: "Dress" }],
  ["unstitched", { slug: "dresses", label: "Dress" }],
  ["unstitched fabric", { slug: "dresses", label: "Dress" }],
  ["unstitched fabrics", { slug: "dresses", label: "Dress" }],
  ["bag", { slug: "bags", label: "Bag" }],
  ["bags", { slug: "bags", label: "Bag" }],
  ["chinese bag", { slug: "bags", label: "Bag" }],
  ["chinese bags", { slug: "bags", label: "Bag" }],
  ["bedsheet", { slug: "bedsheet", label: "Bedsheet" }],
  ["bedsheets", { slug: "bedsheet", label: "Bedsheet" }],
  ["bedsheat", { slug: "bedsheet", label: "Bedsheet" }],
  ["bedsheats", { slug: "bedsheet", label: "Bedsheet" }],
  ["accessory", { slug: "accessories", label: "Accessories" }],
  ["accessories", { slug: "accessories", label: "Accessories" }],
]);

function normalizeCategory(rawCategory, productType = "") {
  const candidates = [rawCategory, productType]
    .map((val) => String(val || "").trim().toLowerCase())
    .filter(Boolean);

  for (const candidate of candidates) {
    if (CATEGORY_ALIASES.has(candidate)) {
      return CATEGORY_ALIASES.get(candidate);
    }
  }

  const fallback = candidates[0] || "";
  if (!fallback) return { slug: "", label: "" };

  const label = fallback
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

  return { slug: fallback.replace(/\s+/g, "-"), label };
}

function parseNumericPrice(value) {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  const cleaned = String(value || "").replace(/[^\d.]/g, "");
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function parseStockQuantity(value) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return null;
  }
  const parsed = Number.parseInt(String(value).replace(/[^\d-]/g, ""), 10);
  if (!Number.isFinite(parsed)) return null;
  return Math.max(0, parsed);
}

function normalizeStoredProduct(item) {
  if (!item || typeof item !== "object") return null;
  const id = String(item.id || item.sku || "").trim();
  if (!id) return null;

  const productType = String(item.productType || "").trim();
  const { slug: category, label: mappedLabel } = normalizeCategory(
    item.category,
    productType,
  );
  const priceAmount =
    typeof item.priceAmount === "number" && Number.isFinite(item.priceAmount)
      ? item.priceAmount
      : parseNumericPrice(item.price);

  const imageUrl = String(item.imageUrl || "").trim();
  const extraImages = Array.isArray(item.images)
    ? item.images.map((u) => String(u).trim()).filter(Boolean)
    : [];
  const images = Array.from(
    new Set([imageUrl, ...extraImages].filter(Boolean)),
  );

  const quantity =
    typeof item.quantity === "number" && Number.isFinite(item.quantity)
      ? Math.max(0, Math.floor(item.quantity))
      : parseStockQuantity(item.quantity);

  const inStock =
    item.inStock !== false && (quantity === null || quantity > 0);

  const itemGroup = String(item.itemGroup || item.subcategory || "").trim();
  const care = {
    iron: String(item.care?.iron || "").trim(),
    wash: String(item.care?.wash || "").trim(),
    note: String(item.care?.note || "").trim(),
  };

  return {
    id,
    sku: String(item.sku || id).trim(),
    category,
    categoryLabel: String(mappedLabel || item.categoryLabel || category).trim(),
    productType,
    itemGroup,
    subcategory: String(item.subcategory || itemGroup).trim(),
    title: String(item.title || "").trim(),
    description: String(item.description || "").trim(),
    price: String(item.price || "").trim(),
    priceAmount,
    imageUrl,
    images,
    href: `product.html?id=${encodeURIComponent(id)}`,
    whatsappText:
      String(item.whatsappText || "").trim() ||
      `Hi, I would like to order ${String(item.title || id).trim()} (SKU: ${String(item.sku || id).trim()}).`,
    featured: Boolean(item.featured),
    inStock,
    quantity,
    color: String(item.color || "").trim(),
    fabric: String(item.fabric || "").trim(),
    care,
    badge: String(item.badge || "").trim(),
    sizes: Array.isArray(item.sizes)
      ? item.sizes.map((s) => String(s).trim()).filter(Boolean)
      : [],
    meta: Array.isArray(item.meta)
      ? item.meta.map((m) => String(m).trim()).filter(Boolean)
      : [],
    mini1: {
      title: String(item.mini1?.title || "Fabric & Color").trim(),
      desc: String(item.mini1?.desc || "").trim(),
    },
    mini2: {
      title: String(item.mini2?.title || "Care Guide").trim(),
      desc: String(item.mini2?.desc || "").trim(),
    },
  };
}

function rowToProduct(row) {
  const safeParse = (raw, fallback) => {
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  };
  return normalizeStoredProduct({
    id: row.id,
    sku: row.sku,
    category: row.category,
    categoryLabel: row.category_label,
    productType: row.product_type,
    itemGroup: row.item_group,
    subcategory: row.subcategory,
    title: row.title,
    description: row.description,
    price: row.price,
    priceAmount: row.price_amount,
    imageUrl: row.image_url,
    images: safeParse(row.images_json, []),
    whatsappText: row.whatsapp_text,
    featured: Boolean(row.featured),
    inStock: Boolean(row.in_stock),
    quantity: row.quantity,
    color: row.color,
    fabric: row.fabric,
    care: safeParse(row.care_json, {}),
    badge: row.badge,
    sizes: safeParse(row.sizes_json, []),
    meta: safeParse(row.meta_json, []),
    mini1: safeParse(row.mini1_json, {}),
    mini2: safeParse(row.mini2_json, {}),
  });
}

/**
 * Create a SQLite-backed product store (node:sqlite) with full CRUD and optional JSON seed.
 * Accepts either a string path (`.db` or `.json`) or `{ dbPath, seedJsonPath }`.
 */
function createProductStore(storeOptions) {
  const opts =
    typeof storeOptions === "string"
      ? storeOptions.endsWith(".json")
        ? {
            dbPath: storeOptions.replace(/\.json$/i, ".db"),
            seedJsonPath: storeOptions,
          }
        : { dbPath: storeOptions, seedJsonPath: null }
      : {
          dbPath: storeOptions.dbPath,
          seedJsonPath: storeOptions.seedJsonPath || null,
        };

  let db = null;
  const state = {
    products: [],
    lastLoadedAt: null,
    lastSyncedAt: null,
    lastSyncError: null,
    warnings: [],
  };

  function ensureDb() {
    if (db) return db;
    fs.mkdirSync(path.dirname(opts.dbPath), { recursive: true });
    db = new DatabaseSync(opts.dbPath);
    db.exec(`
      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        sku TEXT NOT NULL,
        category TEXT NOT NULL,
        category_label TEXT NOT NULL,
        product_type TEXT NOT NULL DEFAULT '',
        item_group TEXT NOT NULL DEFAULT '',
        subcategory TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        price TEXT NOT NULL,
        price_amount REAL,
        image_url TEXT NOT NULL,
        images_json TEXT NOT NULL DEFAULT '[]',
        whatsapp_text TEXT NOT NULL DEFAULT '',
        featured INTEGER NOT NULL DEFAULT 0,
        in_stock INTEGER NOT NULL DEFAULT 1,
        quantity INTEGER,
        color TEXT NOT NULL DEFAULT '',
        fabric TEXT NOT NULL DEFAULT '',
        care_json TEXT NOT NULL DEFAULT '{}',
        badge TEXT NOT NULL DEFAULT '',
        sizes_json TEXT NOT NULL DEFAULT '[]',
        meta_json TEXT NOT NULL DEFAULT '[]',
        mini1_json TEXT NOT NULL DEFAULT '{}',
        mini2_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sync_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
    return db;
  }

  function insertStatement(database) {
    return database.prepare(`
      INSERT INTO products (
        id, sku, category, category_label, product_type, item_group, subcategory,
        title, description, price, price_amount, image_url, images_json,
        whatsapp_text, featured, in_stock, quantity, color, fabric, care_json,
        badge, sizes_json, meta_json, mini1_json, mini2_json, updated_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?
      )
    `);
  }

  function insertProductRow(stmt, product, timestamp) {
    stmt.run(
      product.id,
      product.sku,
      product.category,
      product.categoryLabel,
      product.productType,
      product.itemGroup,
      product.subcategory,
      product.title,
      product.description,
      product.price,
      product.priceAmount,
      product.imageUrl,
      JSON.stringify(product.images),
      product.whatsappText,
      product.featured ? 1 : 0,
      product.inStock ? 1 : 0,
      product.quantity,
      product.color,
      product.fabric,
      JSON.stringify(product.care),
      product.badge,
      JSON.stringify(product.sizes),
      JSON.stringify(product.meta),
      JSON.stringify(product.mini1),
      JSON.stringify(product.mini2),
      timestamp,
    );
  }

  function setMeta(database, key, value) {
    database
      .prepare(
        "INSERT INTO sync_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      )
      .run(key, String(value));
  }

  function readAllFromDb(database) {
    const rows = database
      .prepare("SELECT * FROM products ORDER BY rowid ASC")
      .all();
    state.products = rows.map(rowToProduct).filter(Boolean);

    const metaRows = database.prepare("SELECT key, value FROM sync_meta").all();
    const metaMap = new Map(metaRows.map((r) => [r.key, r.value]));
    state.lastSyncedAt = metaMap.get("lastSyncedAt") || null;
    state.lastSyncError = metaMap.get("lastSyncError") || null;
    try {
      state.warnings = JSON.parse(metaMap.get("warnings") || "[]");
    } catch {
      state.warnings = [];
    }
  }

  async function loadFromDisk() {
    const database = ensureDb();
    const countRow = database
      .prepare("SELECT COUNT(*) AS count FROM products")
      .get();

    if (countRow.count === 0 && opts.seedJsonPath) {
      try {
        const raw = await fsp.readFile(opts.seedJsonPath, "utf8");
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) {
          const normalized = parsed.map(normalizeStoredProduct).filter(Boolean);
          const now = new Date().toISOString();
          database.exec("BEGIN IMMEDIATE");
          try {
            const stmt = insertStatement(database);
            for (const product of normalized) {
              insertProductRow(stmt, product, now);
            }
            database.exec("COMMIT");
          } catch (err) {
            database.exec("ROLLBACK");
            throw err;
          }
        }
      } catch (error) {
        if (error.code !== "ENOENT") {
          throw error;
        }
      }
    }

    readAllFromDb(database);
    state.lastLoadedAt = new Date().toISOString();
    return state.products.length;
  }

  async function saveProducts(products, warnings = []) {
    const database = ensureDb();
    const normalized = products.map(normalizeStoredProduct).filter(Boolean);
    const now = new Date().toISOString();

    database.exec("BEGIN IMMEDIATE");
    try {
      database.exec("DELETE FROM products");
      const stmt = insertStatement(database);
      for (const product of normalized) {
        insertProductRow(stmt, product, now);
      }
      setMeta(database, "lastSyncedAt", now);
      setMeta(database, "lastSyncError", "");
      setMeta(database, "warnings", JSON.stringify(warnings));
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }

    state.products = normalized;
    state.lastLoadedAt = now;
    state.lastSyncedAt = now;
    state.lastSyncError = null;
    state.warnings = [...warnings];

    return normalized.length;
  }

  function createProduct(input) {
    const database = ensureDb();
    const normalized = normalizeStoredProduct(input);
    if (!normalized || !normalized.title || !normalized.category || !normalized.price || !normalized.imageUrl) {
      const err = new Error(
        "Required fields: sku/id, category (or productType), title, price, and imageUrl.",
      );
      err.statusCode = 400;
      throw err;
    }

    const existing = getProductById(normalized.id);
    if (existing) {
      const err = new Error(`Product with ID/SKU "${normalized.id}" already exists.`);
      err.statusCode = 409;
      throw err;
    }

    const now = new Date().toISOString();
    const stmt = insertStatement(database);
    insertProductRow(stmt, normalized, now);
    state.products.push(normalized);
    return normalized;
  }

  function updateProduct(id, patch) {
    const database = ensureDb();
    const existing = getProductById(id);
    if (!existing) return null;

    const merged = normalizeStoredProduct({
      ...existing,
      ...patch,
      id: existing.id,
      sku: patch.sku !== undefined ? patch.sku : existing.sku,
      priceAmount:
        patch.priceAmount !== undefined
          ? patch.priceAmount
          : patch.price !== undefined
            ? parseNumericPrice(patch.price)
            : existing.priceAmount,
      care:
        patch.care && typeof patch.care === "object"
          ? { ...existing.care, ...patch.care }
          : existing.care,
    });

    const now = new Date().toISOString();
    database
      .prepare(
        `
      UPDATE products SET
        sku = ?, category = ?, category_label = ?, product_type = ?,
        item_group = ?, subcategory = ?, title = ?, description = ?,
        price = ?, price_amount = ?, image_url = ?, images_json = ?,
        whatsapp_text = ?, featured = ?, in_stock = ?, quantity = ?,
        color = ?, fabric = ?, care_json = ?, badge = ?,
        sizes_json = ?, meta_json = ?, mini1_json = ?, mini2_json = ?,
        updated_at = ?
      WHERE id = ?
    `,
      )
      .run(
        merged.sku,
        merged.category,
        merged.categoryLabel,
        merged.productType,
        merged.itemGroup,
        merged.subcategory,
        merged.title,
        merged.description,
        merged.price,
        merged.priceAmount,
        merged.imageUrl,
        JSON.stringify(merged.images),
        merged.whatsappText,
        merged.featured ? 1 : 0,
        merged.inStock ? 1 : 0,
        merged.quantity,
        merged.color,
        merged.fabric,
        JSON.stringify(merged.care),
        merged.badge,
        JSON.stringify(merged.sizes),
        JSON.stringify(merged.meta),
        JSON.stringify(merged.mini1),
        JSON.stringify(merged.mini2),
        now,
        existing.id,
      );

    state.products = state.products.map((p) =>
      p.id === existing.id ? merged : p,
    );
    return merged;
  }

  function deleteProduct(id) {
    const database = ensureDb();
    const existing = getProductById(id);
    if (!existing) return null;

    database.prepare("DELETE FROM products WHERE id = ?").run(existing.id);
    state.products = state.products.filter((p) => p.id !== existing.id);
    return existing;
  }

  function recordSyncError(message, warnings = []) {
    const errorText = String(message || "Unknown sync error");
    state.lastSyncError = errorText;
    if (warnings.length) {
      state.warnings = [...warnings];
    }
    if (db) {
      setMeta(db, "lastSyncError", errorText);
      if (warnings.length) {
        setMeta(db, "warnings", JSON.stringify(warnings));
      }
    }
  }

  function getAllProducts(filters = {}) {
    let result = [...state.products];

    if (filters.category) {
      const { slug } = normalizeCategory(filters.category);
      if (slug && slug !== "all") {
        result = result.filter((p) => p.category === slug);
      }
    }

    if (filters.itemGroup || filters.subcategory) {
      const target = String(filters.itemGroup || filters.subcategory)
        .trim()
        .toLowerCase();
      result = result.filter(
        (p) =>
          p.itemGroup.toLowerCase() === target ||
          p.subcategory.toLowerCase() === target,
      );
    }

    if (filters.productType) {
      const targetType = String(filters.productType).trim().toLowerCase();
      result = result.filter((p) => p.productType.toLowerCase() === targetType);
    }

    if (filters.featured === true) {
      result = result.filter((p) => p.featured);
    }

    if (filters.inStock === true) {
      result = result.filter((p) => p.inStock);
    }

    if (filters.q) {
      const query = String(filters.q).trim().toLowerCase();
      result = result.filter(
        (p) =>
          p.title.toLowerCase().includes(query) ||
          p.description.toLowerCase().includes(query) ||
          p.categoryLabel.toLowerCase().includes(query) ||
          p.productType.toLowerCase().includes(query) ||
          p.itemGroup.toLowerCase().includes(query) ||
          p.color.toLowerCase().includes(query) ||
          p.fabric.toLowerCase().includes(query) ||
          p.sku.toLowerCase().includes(query),
      );
    }

    if (typeof filters.minPrice === "number" && Number.isFinite(filters.minPrice)) {
      result = result.filter(
        (p) => p.priceAmount !== null && p.priceAmount >= filters.minPrice,
      );
    }

    if (typeof filters.maxPrice === "number" && Number.isFinite(filters.maxPrice)) {
      result = result.filter(
        (p) => p.priceAmount !== null && p.priceAmount <= filters.maxPrice,
      );
    }

    if (filters.sort === "price-asc") {
      result.sort(
        (a, b) => (a.priceAmount ?? Infinity) - (b.priceAmount ?? Infinity),
      );
    } else if (filters.sort === "price-desc") {
      result.sort(
        (a, b) => (b.priceAmount ?? -Infinity) - (a.priceAmount ?? -Infinity),
      );
    } else if (filters.sort === "title-asc") {
      result.sort((a, b) => a.title.localeCompare(b.title));
    }

    return result;
  }

  function getProductById(id) {
    if (!id) return null;
    const target = String(id).trim();
    return (
      state.products.find((p) => p.id === target || p.sku === target) || null
    );
  }

  function getCategories() {
    const counts = new Map();
    for (const product of state.products) {
      if (!product.category) continue;
      const existing = counts.get(product.category);
      if (existing) {
        existing.count += 1;
        if (product.itemGroup && !existing.itemGroups.includes(product.itemGroup)) {
          existing.itemGroups.push(product.itemGroup);
        }
      } else {
        counts.set(product.category, {
          slug: product.category,
          label: product.categoryLabel || product.category,
          count: 1,
          itemGroups: product.itemGroup ? [product.itemGroup] : [],
        });
      }
    }
    return Array.from(counts.values());
  }

  function getSyncStatus() {
    return {
      count: state.products.length,
      lastLoadedAt: state.lastLoadedAt,
      lastSyncedAt: state.lastSyncedAt,
      lastSyncError: state.lastSyncError,
      warnings: [...state.warnings],
    };
  }

  function close() {
    if (db) {
      db.close();
      db = null;
    }
  }

  return {
    loadFromDisk,
    saveProducts,
    createProduct,
    updateProduct,
    deleteProduct,
    recordSyncError,
    getAllProducts,
    getProductById,
    getCategories,
    getSyncStatus,
    close,
  };
}

module.exports = {
  createProductStore,
  normalizeStoredProduct,
  normalizeCategory,
  parseNumericPrice,
  parseStockQuantity,
};
