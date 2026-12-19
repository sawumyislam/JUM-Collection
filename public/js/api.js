let cachedConfigPromise = null;

export function getConfig() {
  if (!cachedConfigPromise) {
    cachedConfigPromise = fetch("/api/config").then((res) => {
      if (!res.ok) throw new Error("Failed to load store configuration.");
      return res.json();
    });
  }
  return cachedConfigPromise;
}

export async function getProducts(filters = {}) {
  const params = new URLSearchParams();
  for (const [key, val] of Object.entries(filters)) {
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      params.set(key, String(val));
    }
  }
  const query = params.toString();
  const url = query ? `/api/products?${query}` : "/api/products";
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to load products.");
  return res.json();
}

export async function getProductById(id) {
  const res = await fetch(`/api/products/${encodeURIComponent(id)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("Failed to load product.");
  const data = await res.json();
  return data.product || null;
}
