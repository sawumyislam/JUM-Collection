const STORAGE_KEY = "jum_collection_bag_v1";
const listeners = new Set();

function loadInitialItems() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

let items = loadInitialItems();

function persistAndNotify() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors in restricted browsers
  }
  const snapshot = getBagSnapshot();
  listeners.forEach((fn) => fn(snapshot));
}

function makeLineKey(id, size = "") {
  return `${id}::${String(size || "").trim()}`;
}

export function getBagSnapshot() {
  const totalCount = items.reduce((sum, item) => sum + item.qty, 0);
  const subtotal = items.reduce(
    (sum, item) => sum + (item.priceAmount || 0) * item.qty,
    0,
  );
  return {
    items: items.map((i) => ({ ...i })),
    totalCount,
    subtotal,
  };
}

export function subscribeBag(listener) {
  listeners.add(listener);
  listener(getBagSnapshot());
  return () => listeners.delete(listener);
}

/**
 * Add product to bag enforcing stock and quantity caps.
 * @returns {{ ok: boolean, reason?: string }}
 */
export function addToBag(product, { qty = 1, size = "" } = {}) {
  if (!product || product.inStock === false || product.quantity === 0) {
    return { ok: false, reason: "This item is currently out of stock." };
  }

  const lineKey = makeLineKey(product.id, size);
  const maxStock =
    typeof product.quantity === "number" && product.quantity > 0
      ? product.quantity
      : null;

  const existing = items.find((entry) => entry.key === lineKey);
  const requestedQty = Math.max(1, Math.floor(qty));

  if (existing) {
    const nextQty = existing.qty + requestedQty;
    if (maxStock !== null && nextQty > maxStock) {
      existing.qty = maxStock;
      persistAndNotify();
      return {
        ok: true,
        reason: `Maximum available stock (${maxStock}) reached in your cart.`,
      };
    }
    existing.qty = nextQty;
  } else {
    const cappedQty = maxStock !== null ? Math.min(requestedQty, maxStock) : requestedQty;
    items.push({
      key: lineKey,
      id: product.id,
      sku: product.sku || product.id,
      title: product.title,
      priceAmount:
        typeof product.priceAmount === "number" ? product.priceAmount : 0,
      price: product.price,
      imageUrl: product.imageUrl,
      href: product.href || `product.html?id=${encodeURIComponent(product.id)}`,
      size: String(size || "").trim(),
      color: product.color || "",
      qty: cappedQty,
      maxStock,
    });
  }

  persistAndNotify();
  return { ok: true };
}

export function updateBagQty(key, delta) {
  const entry = items.find((item) => item.key === key);
  if (!entry) return;

  const nextQty = entry.qty + delta;
  if (nextQty <= 0) {
    items = items.filter((item) => item.key !== key);
  } else if (entry.maxStock !== null && nextQty > entry.maxStock) {
    entry.qty = entry.maxStock;
  } else {
    entry.qty = nextQty;
  }
  persistAndNotify();
}

export function removeFromBag(key) {
  items = items.filter((item) => item.key !== key);
  persistAndNotify();
}

export function clearBag() {
  items = [];
  persistAndNotify();
}

export function buildBagWhatsAppUrl(
  whatsappNumber,
  currencySymbol = "৳",
  customerNote = "",
) {
  const { items: bagItems, subtotal } = getBagSnapshot();
  const lines = ["Hello JUM COLLECTION! I would like to place an order:", ""];

  bagItems.forEach((item, index) => {
    const variantParts = [
      item.size ? `Size: ${item.size}` : "",
      item.color ? `Color: ${item.color}` : "",
    ]
      .filter(Boolean)
      .join(", ");
    const lineTotal = (item.priceAmount || 0) * item.qty;
    lines.push(
      `${index + 1}. ${item.title} (SKU: ${item.sku})${variantParts ? ` [${variantParts}]` : ""} × ${item.qty} = ${currencySymbol}${lineTotal.toLocaleString("en-US")}`,
    );
  });

  lines.push("");
  lines.push(
    `Estimated Subtotal: ${currencySymbol}${subtotal.toLocaleString("en-US")}`,
  );
  if (customerNote && customerNote.trim()) {
    lines.push(`Delivery Note / Address: ${customerNote.trim()}`);
  }

  const encoded = encodeURIComponent(lines.join("\n"));
  const num = String(whatsappNumber || "").replace(/[^\d]/g, "");
  return num
    ? `https://wa.me/${num}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}
