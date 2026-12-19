const {
  normalizeCategory,
  parseNumericPrice,
  parseStockQuantity,
} = require("./productStore");

function sanitizeUrl(rawUrl) {
  const value = String(rawUrl || "").trim();
  if (!value) return null;

  if (value.startsWith("/") && !value.startsWith("//")) {
    return value;
  }

  try {
    const parsed = new URL(value);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function parseBooleanFlag(value, defaultValue = false) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return defaultValue;
  }
  const normalized = String(value).trim().toLowerCase();
  if (["true", "1", "yes", "y", "in stock", "available"].includes(normalized)) {
    return true;
  }
  if (
    ["false", "0", "no", "n", "out of stock", "sold out", "unavailable"].includes(
      normalized,
    )
  ) {
    return false;
  }
  return defaultValue;
}

function parseCsvList(value) {
  if (!value) return [];
  return String(value)
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function normalizeHeaderKey(header) {
  return String(header || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
}

/**
 * Validate and normalize raw rows from the Google Apps Script JSON payload.
 * Supports both legacy columns and extended boutique schema:
 * SKU, Title, Price, Stock, Quantity, Product Type, Color, Fabric,
 * Care-Iron, Care-Wash, Item Group.
 * @param {Array<Record<string, unknown>>} rows
 */
function productsFromRows(rows) {
  if (!Array.isArray(rows) || !rows.length) {
    throw new Error("The Google Sheet has no product rows.");
  }

  const headerMap = {};
  Object.keys(rows[0]).forEach((key) => {
    headerMap[normalizeHeaderKey(key)] = key;
  });

  const hasIdOrSku = Boolean(headerMap.id || headerMap.sku);
  const hasCategoryOrType = Boolean(
    headerMap.category || headerMap.producttype || headerMap.type,
  );
  const missing = [];
  if (!hasIdOrSku) missing.push("id or sku");
  if (!hasCategoryOrType) missing.push("category or product type");
  if (!headerMap.title) missing.push("title");
  if (!headerMap.price) missing.push("price");
  if (!headerMap.imageurl) missing.push("imageUrl");

  if (missing.length) {
    throw new Error(`Missing columns: ${missing.join(", ")}.`);
  }

  const products = [];
  const warnings = [];
  const seenIds = new Set();

  rows.forEach((row, index) => {
    const rowNum = index + 2;
    const value = (...aliases) => {
      for (const alias of aliases) {
        const key = headerMap[normalizeHeaderKey(alias)];
        if (key !== undefined && row[key] !== undefined && String(row[key]).trim() !== "") {
          return row[key];
        }
      }
      return undefined;
    };

    const sku = String(value("sku", "id") ?? "").trim();
    const id = String(value("id", "sku") ?? "").trim();
    const productType = String(value("product type", "producttype", "type") ?? "").trim();
    const rawCategory = String(value("category") ?? "").trim();
    const { slug: category, label: categoryLabel } = normalizeCategory(
      rawCategory,
      productType,
    );
    const title = String(value("title") ?? "").trim();
    const price = String(value("price") ?? "").trim();
    const rawImageUrl = String(value("imageurl", "image") ?? "").trim();

    if (!id && !category && !title && !price && !rawImageUrl) {
      return; // skip blank rows
    }

    const missingFields = [];
    if (!id) missingFields.push("id/sku");
    if (!category) missingFields.push("category/product type");
    if (!title) missingFields.push("title");
    if (!price) missingFields.push("price");
    if (!rawImageUrl) missingFields.push("imageUrl");

    if (missingFields.length) {
      warnings.push(
        `Row ${rowNum} (${id || "no id"}): skipped, missing ${missingFields.join(", ")}.`,
      );
      return;
    }

    if (seenIds.has(id)) {
      warnings.push(`Row ${rowNum} (${id}): skipped duplicate product id/sku.`);
      return;
    }

    const imageUrl = sanitizeUrl(rawImageUrl);
    if (!imageUrl) {
      warnings.push(`Row ${rowNum} (${id}): skipped, invalid imageUrl.`);
      return;
    }

    const priceAmount = parseNumericPrice(price);
    if (priceAmount === null) {
      warnings.push(
        `Row ${rowNum} (${id}): price "${price}" is not numeric; price filters may omit it.`,
      );
    }

    const galleryRaw = parseCsvList(
      value("galleryurls", "gallery", "images"),
    );
    const validGallery = [];
    for (const candidate of galleryRaw) {
      const cleanUrl = sanitizeUrl(candidate);
      if (cleanUrl) {
        validGallery.push(cleanUrl);
      } else {
        warnings.push(
          `Row ${rowNum} (${id}): ignored invalid gallery URL "${candidate}".`,
        );
      }
    }

    const itemGroup = String(
      value("item group", "itemgroup", "subcategory") ?? "",
    ).trim();
    const color = String(value("color", "colour") ?? "").trim();
    const fabric = String(value("fabric", "material") ?? "").trim();
    const care = {
      iron: String(value("care-iron", "careiron", "iron") ?? "").trim(),
      wash: String(value("care-wash", "carewash", "wash") ?? "").trim(),
      note: String(value("care", "careinstructions") ?? "").trim(),
    };

    const quantity = parseStockQuantity(value("quantity", "qty", "stockqty"));
    const stockFlag = parseBooleanFlag(value("stock", "instock"), true);
    const inStock = stockFlag && (quantity === null || quantity > 0);

    const description =
      String(value("description") ?? "").trim() ||
      [productType, itemGroup, fabric, color].filter(Boolean).join(" · ") ||
      title;

    const whatsappText =
      String(value("whatsapptext") ?? "").trim() ||
      `Hi, I would like to order ${title} (SKU: ${sku}).`;

    const meta = [];
    for (let i = 1; i <= 4; i += 1) {
      const metaValue = value(`meta${i}`);
      if (metaValue) meta.push(String(metaValue).trim());
    }
    if (!meta.length) {
      if (productType) meta.push(`Type: ${productType}`);
      if (itemGroup) meta.push(`Group: ${itemGroup}`);
      if (fabric) meta.push(`Fabric: ${fabric}`);
      if (color) meta.push(`Color: ${color}`);
    }

    const careSummary = [
      care.wash ? `Wash: ${care.wash}` : "",
      care.iron ? `Iron: ${care.iron}` : "",
      care.note,
    ]
      .filter(Boolean)
      .join(" · ");

    const images = Array.from(new Set([imageUrl, ...validGallery]));
    const sizes = parseCsvList(value("sizes", "variants"));

    seenIds.add(id);
    products.push({
      id,
      sku,
      category,
      categoryLabel,
      productType,
      itemGroup,
      subcategory: itemGroup,
      title,
      description,
      price,
      priceAmount,
      imageUrl,
      images,
      href: `product.html?id=${encodeURIComponent(id)}`,
      whatsappText,
      featured: parseBooleanFlag(value("featured"), false),
      inStock,
      quantity,
      color,
      fabric,
      care,
      badge: String(value("badge") ?? "").trim(),
      sizes,
      meta,
      mini1: {
        title: String(value("mini1_title") || "Fabric & Color").trim(),
        desc: String(
          value("mini1_desc") ||
            [fabric, color].filter(Boolean).join(" · "),
        ).trim(),
      },
      mini2: {
        title: String(value("mini2_title") || "Care Guide").trim(),
        desc: String(value("mini2_desc") || careSummary).trim(),
      },
    });
  });

  if (!products.length) {
    throw new Error(
      "No valid product rows remained after validation. Existing catalog was preserved.",
    );
  }

  return { products, warnings };
}

/**
 * Create the Google Sheets synchronization service.
 * @param {{ sheetsConfig: { webAppUrl: string, fetchTimeoutMs: number }, productStore: ReturnType<import("./productStore").createProductStore>, fetchImpl?: typeof fetch }} deps
 */
function createSheetsSyncService({
  sheetsConfig,
  productStore,
  fetchImpl = fetch,
}) {
  let inFlightSync = null;

  async function sync() {
    if (!sheetsConfig.webAppUrl) {
      const msg =
        "GOOGLE_SHEETS_WEB_APP_URL is not configured. Deploy google-apps-script/Code.gs and set the Web App URL.";
      productStore.recordSyncError(msg);
      throw new Error(msg);
    }

    if (inFlightSync) {
      return inFlightSync;
    }

    inFlightSync = (async () => {
      const controller = new AbortController();
      const timeout = setTimeout(
        () => controller.abort(),
        sheetsConfig.fetchTimeoutMs,
      );

      try {
        const response = await fetchImpl(sheetsConfig.webAppUrl, {
          signal: controller.signal,
          redirect: "follow",
          cache: "no-store",
        });
        const responseText = await response.text();

        if (!response.ok) {
          throw new Error(`Google Sheets returned HTTP ${response.status}.`);
        }

        if (response.headers.get("content-type")?.includes("text/html")) {
          if (responseText.includes("doGet")) {
            throw new Error(
              "Google Apps Script doGet() is not deployed. Deploy a new web app version.",
            );
          }
          throw new Error("Google Apps Script returned an HTML error page.");
        }

        let data;
        try {
          data = JSON.parse(responseText);
        } catch {
          throw new Error("Google Apps Script returned invalid JSON.");
        }

        const { products, warnings } = productsFromRows(data.rows);
        const count = await productStore.saveProducts(products, warnings);
        return { count, warnings };
      } catch (error) {
        const message =
          error.name === "AbortError"
            ? `Google Sheets request timed out after ${sheetsConfig.fetchTimeoutMs}ms.`
            : error.message || "Could not sync products from Google Sheets.";
        productStore.recordSyncError(message);
        throw new Error(message);
      } finally {
        clearTimeout(timeout);
        inFlightSync = null;
      }
    })();

    return inFlightSync;
  }

  async function pushMutation(action, product) {
    if (!sheetsConfig.webAppUrl) {
      return { synced: false, note: "No Google Sheets Web App URL configured." };
    }

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      sheetsConfig.fetchTimeoutMs,
    );

    try {
      const response = await fetchImpl(sheetsConfig.webAppUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, product }),
        signal: controller.signal,
      });
      const text = await response.text();
      if (!response.ok) {
        return { synced: false, note: `Sheet returned HTTP ${response.status}.` };
      }
      try {
        const parsed = JSON.parse(text);
        if (parsed.error) {
          return { synced: false, note: parsed.error };
        }
        return { synced: true, note: parsed.message || "Updated in Google Sheet." };
      } catch {
        return { synced: false, note: "Apps Script doPost() is not deployed yet." };
      }
    } catch (error) {
      return {
        synced: false,
        note:
          error.name === "AbortError"
            ? "Google Sheet push timed out."
            : error.message || "Google Sheet push failed.",
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  return { sync, pushMutation };
}

module.exports = {
  createSheetsSyncService,
  productsFromRows,
  sanitizeUrl,
  parseBooleanFlag,
  normalizeHeaderKey,
};
