const PLACEHOLDER_SVG =
  "data:image/svg+xml;charset=UTF-8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500">' +
      '<rect width="400" height="500" fill="#faf8f8"/>' +
      '<rect x="16" y="16" width="368" height="468" fill="none" stroke="#e9e0e0" stroke-width="2"/>' +
      '<text x="200" y="248" text-anchor="middle" fill="#9e1b24" font-family="Georgia,serif" font-size="22">JUM COLLECTION</text>' +
      '<text x="200" y="278" text-anchor="middle" fill="#7a6d6d" font-family="sans-serif" font-size="13">Image unavailable</text>' +
    "</svg>",
  );

/**
 * Safe DOM element helper avoiding raw HTML string interpolation.
 */
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs || {})) {
    if (val === undefined || val === null || val === false) continue;
    if (key === "className") {
      node.className = val;
    } else if (key === "text") {
      node.textContent = String(val);
    } else if (key === "dataset" && typeof val === "object") {
      for (const [dKey, dVal] of Object.entries(val)) {
        if (dVal !== undefined && dVal !== null) {
          node.dataset[dKey] = String(dVal);
        }
      }
    } else if (key.startsWith("on") && typeof val === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), val);
    } else if (val === true) {
      node.setAttribute(key, "");
    } else {
      node.setAttribute(key, String(val));
    }
  }

  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    if (child === undefined || child === null || child === false) continue;
    if (typeof child === "string" || typeof child === "number") {
      node.appendChild(document.createTextNode(String(child)));
    } else {
      node.appendChild(child);
    }
  }

  return node;
}

export function clearNode(node) {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

export function formatBdtPrice(productOrAmount, symbol = "৳") {
  if (typeof productOrAmount === "number" && Number.isFinite(productOrAmount)) {
    return `${symbol}${productOrAmount.toLocaleString("en-US")}`;
  }
  if (productOrAmount && typeof productOrAmount === "object") {
    if (
      typeof productOrAmount.priceAmount === "number" &&
      Number.isFinite(productOrAmount.priceAmount)
    ) {
      return `${symbol}${productOrAmount.priceAmount.toLocaleString("en-US")}`;
    }
    const raw = String(productOrAmount.price || "").trim();
    if (!raw) return "";
    return raw.startsWith(symbol) ? raw : `${symbol}${raw}`;
  }
  return "";
}

export function createSafeImage(src, alt, className = "") {
  const img = el("img", {
    src: src || PLACEHOLDER_SVG,
    alt: alt || "JUM COLLECTION product",
    className,
    loading: "lazy",
  });
  img.addEventListener(
    "error",
    () => {
      if (img.src !== PLACEHOLDER_SVG) {
        img.src = PLACEHOLDER_SVG;
      }
    },
    { once: true },
  );
  return img;
}
