const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs").promises;
const os = require("node:os");
const path = require("node:path");

const {
  productsFromRows,
  createSheetsSyncService,
  sanitizeUrl,
} = require("../src/services/sheetsSync");
const { createProductStore } = require("../src/services/productStore");

describe("sanitizeUrl", () => {
  it("allows https, http, and single-slash relative paths", () => {
    assert.equal(sanitizeUrl("https://cdn.example.com/a.jpg"), "https://cdn.example.com/a.jpg");
    assert.equal(sanitizeUrl("/images/dress.jpg"), "/images/dress.jpg");
  });

  it("blocks javascript:, data:, and protocol-relative URLs", () => {
    assert.equal(sanitizeUrl("javascript:alert(1)"), null);
    assert.equal(sanitizeUrl("data:text/html,<script>"), null);
    assert.equal(sanitizeUrl("//evil.example.com/a.jpg"), null);
  });
});

describe("productsFromRows", () => {
  it("supports SKU-based boutique schema with Unstitched Fabrics, care, color, fabric, and stock qty", () => {
    const { products, warnings } = productsFromRows([
      {
        SKU: "JUM-UF-01",
        Title: "Jamun Lawn 3-Piece",
        Price: "৳2,450",
        Stock: "In Stock",
        Quantity: "8",
        "Product Type": "Unstitched Fabrics",
        Color: "Crimson Red",
        Fabric: "Pure Swiss Lawn",
        "Care-Iron": "Medium steam iron",
        "Care-Wash": "Gentle cold hand wash",
        "Item Group": "Rang Pasand",
        ImageUrl: "https://cdn.example.com/lawn.jpg",
        Featured: "true",
      },
      {
        SKU: "JUM-BS-02",
        Category: "Bedsheat",
        Title: "Botanical King Bedsheet",
        Price: "1800",
        Stock: "In Stock",
        Quantity: "0",
        "Product Type": "Bedsheet",
        Color: "Ivory & Maroon",
        Fabric: "Twill Cotton",
        "Care-Iron": "Warm iron",
        "Care-Wash": "Machine wash cold",
        "Item Group": "King Size",
        ImageUrl: "https://cdn.example.com/bedsheet.jpg",
      },
    ]);

    assert.equal(products.length, 2);
    assert.equal(warnings.length, 0);

    const dress = products[0];
    assert.equal(dress.id, "JUM-UF-01");
    assert.equal(dress.sku, "JUM-UF-01");
    assert.equal(dress.category, "dresses");
    assert.equal(dress.categoryLabel, "Dress");
    assert.equal(dress.productType, "Unstitched Fabrics");
    assert.equal(dress.itemGroup, "Rang Pasand");
    assert.equal(dress.color, "Crimson Red");
    assert.equal(dress.fabric, "Pure Swiss Lawn");
    assert.equal(dress.care.iron, "Medium steam iron");
    assert.equal(dress.care.wash, "Gentle cold hand wash");
    assert.equal(dress.quantity, 8);
    assert.equal(dress.inStock, true);
    assert.equal(dress.priceAmount, 2450);
    assert.match(dress.whatsappText, /JUM-UF-01/);

    const bedsheet = products[1];
    assert.equal(bedsheet.category, "bedsheet");
    assert.equal(bedsheet.categoryLabel, "Bedsheet");
    assert.equal(bedsheet.quantity, 0);
    assert.equal(bedsheet.inStock, false); // quantity=0 forces out of stock
  });

  it("skips duplicate IDs and unsafe imageUrl rows with warnings", () => {
    const { products, warnings } = productsFromRows([
      {
        id: "bag-1",
        category: "Bags",
        title: "Chinese Structured Tote",
        description: "Woven everyday tote.",
        price: "1200",
        "Item Group": "Chinese",
        imageUrl: "https://cdn.example.com/tote.jpg",
        whatsappText: "Buy Chinese Tote",
      },
      {
        id: "bag-1",
        category: "Bags",
        title: "Duplicate Tote",
        description: "Duplicate ID.",
        price: "1200",
        imageUrl: "https://cdn.example.com/tote2.jpg",
        whatsappText: "Buy",
      },
      {
        id: "bag-2",
        category: "Bags",
        title: "Bad Image Bag",
        description: "Unsafe image URL.",
        price: "900",
        imageUrl: "javascript:alert(1)",
        whatsappText: "Buy",
      },
    ]);

    assert.equal(products.length, 1);
    assert.equal(products[0].id, "bag-1");
    assert.equal(products[0].itemGroup, "Chinese");
    assert.equal(warnings.length, 2);
  });
});

describe("createSheetsSyncService", () => {
  it("writes products atomically and preserves previous catalog if a later sync fails", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "jum-store-"));
    const jsonPath = path.join(tmpDir, "products.json");
    const store = createProductStore(jsonPath);

    let mode = "ok";
    const mockFetch = async () => {
      if (mode === "ok") {
        return new Response(
          JSON.stringify({
            rows: [
              {
                id: "101",
                category: "dresses",
                title: "Dhakai Muslin Dress",
                description: "Airy muslin silhouette.",
                price: "3200",
                imageUrl: "https://cdn.example.com/muslin.jpg",
                whatsappText: "Order Dhakai Muslin Dress",
                featured: "true",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response("<html>Error</html>", {
        status: 500,
        headers: { "content-type": "text/html" },
      });
    };

    const syncService = createSheetsSyncService({
      sheetsConfig: { webAppUrl: "https://sheets.test/exec", fetchTimeoutMs: 2000 },
      productStore: store,
      fetchImpl: mockFetch,
    });

    const first = await syncService.sync();
    assert.equal(first.count, 1);
    assert.equal(store.getAllProducts().length, 1);

    mode = "fail";
    await assert.rejects(() => syncService.sync(), /HTTP 500/);

    assert.equal(store.getAllProducts().length, 1);
    assert.match(store.getSyncStatus().lastSyncError, /HTTP 500/);

    store.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("throws a clear config error if GOOGLE_SHEETS_WEB_APP_URL is unset", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "jum-unconf-"));
    const store = createProductStore(path.join(tmpDir, "store.db"));
    await store.loadFromDisk();

    const syncService = createSheetsSyncService({
      sheetsConfig: { webAppUrl: "", fetchTimeoutMs: 2000 },
      productStore: store,
    });

    await assert.rejects(
      () => syncService.sync(),
      /GOOGLE_SHEETS_WEB_APP_URL is not configured/,
    );
    const pushRes = await syncService.pushMutation("create", { id: "x" });
    assert.equal(pushRes.synced, false);

    store.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });
});
