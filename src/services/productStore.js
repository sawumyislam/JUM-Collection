const fs = require("fs").promises;
const path = require("path");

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
    categoryLabel: String(item.categoryLabel || mappedLabel || category).trim(),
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
    whatsappText: String(item.whatsappText || "").trim(),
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

/**
 * Create an atomic JSON-backed product store with an in-memory read cache.
 * @param {string} productsJsonPath
 */
function createProductStore(productsJsonPath) {
  const state = {
    products: [],
    lastLoadedAt: null,
    lastSyncedAt: null,
    lastSyncError: null,
    warnings: [],
  };

  async function loadFromDisk() {
    try {
      const raw = await fs.readFile(productsJsonPath, "utf8");
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        throw new Error("products.json root must be an array.");
      }
      state.products = parsed.map(normalizeStoredProduct).filter(Boolean);
      state.lastLoadedAt = new Date().toISOString();
      return state.products.length;
    } catch (error) {
      if (error.code === "ENOENT") {
        state.products = [];
        state.lastLoadedAt = new Date().toISOString();
        return 0;
      }
      throw error;
    }
  }

  async function saveProducts(products, warnings = []) {
    const normalized = products.map(normalizeStoredProduct).filter(Boolean);
    const dir = path.dirname(productsJsonPath);
    await fs.mkdir(dir, { recursive: true });

    const tmpPath = `${productsJsonPath}.tmp-${process.pid}-${Date.now()}`;
    const payload = JSON.stringify(normalized, null, 2);
    await fs.writeFile(tmpPath, payload, "utf8");
    await fs.rename(tmpPath, productsJsonPath);

    const now = new Date().toISOString();
    state.products = normalized;
    state.lastLoadedAt = now;
    state.lastSyncedAt = now;
    state.lastSyncError = null;
    state.warnings = [...warnings];

    return normalized.length;
  }

  function recordSyncError(message, warnings = []) {
    state.lastSyncError = String(message || "Unknown sync error");
    if (warnings.length) {
      state.warnings = [...warnings];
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

  return {
    loadFromDisk,
    saveProducts,
    recordSyncError,
    getAllProducts,
    getProductById,
    getCategories,
    getSyncStatus,
  };
}

module.exports = {
  createProductStore,
  normalizeStoredProduct,
  normalizeCategory,
  parseNumericPrice,
  parseStockQuantity,
};
