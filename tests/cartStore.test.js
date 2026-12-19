const { describe, it, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

// Minimal localStorage polyfill before importing ES module cartStore
const memoryStorage = new Map();
globalThis.localStorage = {
  getItem: (key) => (memoryStorage.has(key) ? memoryStorage.get(key) : null),
  setItem: (key, val) => memoryStorage.set(key, String(val)),
  removeItem: (key) => memoryStorage.delete(key),
  clear: () => memoryStorage.clear(),
};

describe("cartStore stock guardrails & WhatsApp checkout", () => {
  let cartStore;

  beforeEach(async () => {
    memoryStorage.clear();
    cartStore = await import("../public/js/cartStore.js");
    cartStore.clearBag();
  });

  it("rejects out-of-stock items", () => {
    const res = cartStore.addToBag({
      id: "sku-1",
      title: "Sold Out Bag",
      priceAmount: 1500,
      inStock: false,
      quantity: 0,
    });
    assert.equal(res.ok, false);
    assert.equal(cartStore.getBagSnapshot().totalCount, 0);
  });

  it("caps added and incremented quantities at available stock quantity", () => {
    const product = {
      id: "sku-2",
      sku: "JUM-UF-02",
      title: "Jaypuri Unstitched",
      priceAmount: 2200,
      inStock: true,
      quantity: 2,
      color: "Crimson",
    };

    const first = cartStore.addToBag(product, { qty: 1, size: "Unstitched" });
    assert.equal(first.ok, true);

    const second = cartStore.addToBag(product, { qty: 5, size: "Unstitched" });
    assert.equal(second.ok, true);
    assert.match(second.reason, /Maximum available stock \(2\)/);

    const snap = cartStore.getBagSnapshot();
    assert.equal(snap.totalCount, 2);
    assert.equal(snap.subtotal, 4400);

    const url = cartStore.buildBagWhatsAppUrl("8801719133076", "৳", "Dhanmondi");
    assert.match(url, /^https:\/\/wa\.me\/8801719133076\?text=/);
    const decoded = decodeURIComponent(url.split("text=")[1]);
    assert.match(decoded, /JUM-UF-02/);
    assert.match(decoded, /4,400/);
    assert.match(decoded, /Dhanmondi/);
  });
});
