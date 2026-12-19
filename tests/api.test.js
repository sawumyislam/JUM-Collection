const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs").promises;
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { PassThrough } = require("node:stream");

const { loadConfig } = require("../src/config");
const { createProductStore } = require("../src/services/productStore");
const { createApp } = require("../src/app");

/**
 * Dispatch an HTTP request directly through an Express app without opening a TCP socket.
 */
function invokeApp(app, { method = "GET", url = "/", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const socket = new PassThrough();
    socket.remoteAddress = "127.0.0.1";

    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = url;

    const payloadBuffer =
      body !== undefined
        ? Buffer.from(typeof body === "string" ? body : JSON.stringify(body), "utf8")
        : null;

    const normalizedHeaders = Object.fromEntries(
      Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]),
    );
    if (payloadBuffer) {
      if (!normalizedHeaders["content-type"]) {
        normalizedHeaders["content-type"] = "application/json";
      }
      normalizedHeaders["content-length"] = String(payloadBuffer.length);
    }
    req.headers = normalizedHeaders;

    const res = new http.ServerResponse(req);
    res.assignSocket(socket);

    const bodyChunks = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    let settled = false;
    const finishResponse = () => {
      if (settled) return;
      settled = true;
      const text = Buffer.concat(bodyChunks).toString("utf8");
      const rawHeaders = res.getHeaders();
      resolve({
        status: res.statusCode,
        headers: rawHeaders,
        text,
        json: () => JSON.parse(text),
      });
    };

    res.write = (chunk, encoding, cb) => {
      if (typeof encoding === "function") {
        cb = encoding;
        encoding = undefined;
      }
      if (chunk) {
        bodyChunks.push(
          Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding),
        );
      }
      return origWrite(chunk, encoding, cb);
    };

    res.end = (chunk, encoding, cb) => {
      if (typeof chunk === "function") {
        cb = chunk;
        chunk = undefined;
      } else if (typeof encoding === "function") {
        cb = encoding;
        encoding = undefined;
      }
      if (chunk) {
        bodyChunks.push(
          Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding),
        );
      }
      const ret = origEnd(chunk, encoding, cb);
      queueMicrotask(finishResponse);
      return ret;
    };

    res.on("finish", finishResponse);

    res.on("error", reject);
    app(req, res);
    if (payloadBuffer) {
      req.push(payloadBuffer);
    }
    req.push(null);
  });
}

describe("loadConfig", () => {
  it("throws in production if default admin credentials are used", () => {
    assert.throws(
      () => loadConfig({ NODE_ENV: "production" }),
      /ADMIN_USER and ADMIN_PASS/,
    );
  });

  it("loads BDT and WhatsApp defaults cleanly in development", () => {
    const cfg = loadConfig({ NODE_ENV: "development" });
    assert.equal(cfg.publicConfig.currencySymbol, "৳");
    assert.equal(cfg.publicConfig.currencyCode, "BDT");
    assert.equal(cfg.publicConfig.whatsappNumber, "8801719133076");
    assert.equal(cfg.admin.usingDefaultAdminCreds, true);
  });

  it("uses /tmp/store.db when running on Vercel", () => {
    const cfg = loadConfig({ NODE_ENV: "production", VERCEL: "1", ADMIN_USER: "u", ADMIN_PASS: "p" });
    assert.equal(cfg.isVercel, true);
    assert.equal(cfg.paths.dbPath, "/tmp/store.db");
  });
});

describe("Express app security & catalog APIs", () => {
  let tmpDir;
  let dbPath;
  let productStore;
  let app;
  const pushedMutations = [];
  const adminPassWithColon = "secret:pass:123";

  before(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "jum-api-"));
    dbPath = path.join(tmpDir, "store.db");

    const config = loadConfig({
      NODE_ENV: "production",
      ADMIN_USER: "owner",
      ADMIN_PASS: adminPassWithColon,
    });
    config.paths.dbPath = dbPath;

    productStore = createProductStore({ dbPath });
    await productStore.saveProducts([
      {
        id: "d-1",
        sku: "d-1",
        category: "dresses",
        categoryLabel: "Dress",
        productType: "Unstitched Fabrics",
        itemGroup: "Jaypuri",
        title: "Crimson Linen Unstitched",
        description: "Breathable handcrafted unstitched 3-piece.",
        price: "1850",
        priceAmount: 1850,
        color: "Crimson",
        fabric: "Cotton Linen",
        imageUrl: "https://cdn.example.com/kurti.jpg",
        whatsappText: "Interested in Crimson Linen Unstitched",
        featured: true,
        inStock: true,
        quantity: 6,
        badge: "New",
      },
      {
        id: "b-1",
        sku: "b-1",
        category: "bags",
        categoryLabel: "Bag",
        productType: "Chinese",
        itemGroup: "Chinese",
        title: "Chinese Heritage Tote",
        description: "Spacious everyday carryall.",
        price: "1250",
        priceAmount: 1250,
        imageUrl: "https://cdn.example.com/tote.jpg",
        whatsappText: "Interested in Chinese Heritage Tote",
        featured: false,
        inStock: true,
        quantity: 4,
      },
    ]);

    const mockSync = {
      sync: async () => ({ count: 2, warnings: [] }),
      pushMutation: async (action, product) => {
        pushedMutations.push({ action, id: product.id });
        return { synced: true, note: `Sheet ${action} ok` };
      },
    };

    app = createApp({ config, productStore, sheetsSync: mockSync });
  });

  after(async () => {
    if (productStore) {
      productStore.close();
    }
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("blocks access to server source, package.json, Code.gs, and data files", async () => {
    for (const blockedPath of [
      "/src/server.js",
      "/package.json",
      "/js/package.json",
      "/google-apps-script/Code.gs",
      "/data/products.json",
    ]) {
      const res = await invokeApp(app, { url: blockedPath });
      assert.equal(res.status, 404, `${blockedPath} should not be served`);
    }
  });

  it("serves public storefront pages and all CSS/JS modules", async () => {
    for (const asset of [
      "/index.html",
      "/dresses.html",
      "/bags.html",
      "/product.html",
      "/css/tokens.css",
      "/css/base.css",
      "/css/components.css",
      "/css/pages.css",
      "/js/api.js",
      "/js/dom.js",
      "/js/cartStore.js",
      "/js/components/siteShell.js",
      "/js/components/productCard.js",
      "/js/components/zoomModal.js",
      "/js/pages/home.js",
      "/js/pages/collection.js",
      "/js/pages/product.js",
      "/js/pages/admin.js",
    ]) {
      const res = await invokeApp(app, { url: asset });
      assert.equal(res.status, 200, `${asset} should return 200`);
    }
  });

  it("enforces Basic Auth on /admin.html and admin APIs, including colons in password", async () => {
    const unauthAdmin = await invokeApp(app, { url: "/admin.html" });
    assert.equal(unauthAdmin.status, 401);

    const unauthSlash = await invokeApp(app, { url: "/admin.html/" });
    assert.equal(unauthSlash.status, 401);

    const unauthSync = await invokeApp(app, {
      method: "POST",
      url: "/api/sync-products",
    });
    assert.equal(unauthSync.status, 401);

    const authHeader = `Basic ${Buffer.from(`owner:${adminPassWithColon}`).toString("base64")}`;
    const authedAdmin = await invokeApp(app, {
      url: "/admin.html",
      headers: { Authorization: authHeader },
    });
    assert.equal(authedAdmin.status, 200);

    const authedStatus = await invokeApp(app, {
      url: "/api/sync-status",
      headers: { Authorization: authHeader },
    });
    assert.equal(authedStatus.status, 200);
    const statusBody = authedStatus.json();
    assert.equal(statusBody.count, 2);

    const authedSync = await invokeApp(app, {
      method: "POST",
      url: "/api/sync-products",
      headers: { Authorization: authHeader },
    });
    assert.equal(authedSync.status, 200);
    assert.equal(authedSync.json().count, 2);
  });

  it("serves /api/config, /api/products filters, and 404 for unknown product IDs", async () => {
    const cfgRes = await invokeApp(app, { url: "/api/config" });
    assert.equal(cfgRes.status, 200);
    const cfg = cfgRes.json();
    assert.equal(cfg.currencySymbol, "৳");
    assert.equal(cfg.categories.length, 2);

    const listRes = await invokeApp(app, { url: "/api/products?sort=price-asc" });
    const listData = listRes.json();
    assert.equal(listData.total, 2);
    assert.equal(listData.products[0].id, "b-1");

    const searchRes = await invokeApp(app, { url: "/api/products?q=jaypuri" });
    const searchData = searchRes.json();
    assert.equal(searchData.total, 1);
    assert.equal(searchData.products[0].id, "d-1");

    const groupRes = await invokeApp(app, {
      url: "/api/products?itemGroup=Chinese",
    });
    const groupData = groupRes.json();
    assert.equal(groupData.total, 1);
    assert.equal(groupData.products[0].id, "b-1");

    const missingRes = await invokeApp(app, {
      url: "/api/products/nonexistent-id",
    });
    assert.equal(missingRes.status, 404);
  });

  it("redirects legacy dress.html and bag.html routes", async () => {
    const dressRedirect = await invokeApp(app, { url: "/dress.html" });
    assert.equal(dressRedirect.status, 301);
    assert.equal(dressRedirect.headers.location, "/dresses.html");

    const bagRedirect = await invokeApp(app, { url: "/bag.html" });
    assert.equal(bagRedirect.status, 301);
    assert.equal(bagRedirect.headers.location, "/bags.html");
  });

  it("supports authenticated CRUD persisted in SQLite and pushes mutations", async () => {
    const unauthCreate = await invokeApp(app, {
      method: "POST",
      url: "/api/products",
      body: { sku: "NEW-1", title: "Test", price: "999", category: "dresses", imageUrl: "https://cdn.example.com/x.jpg" },
    });
    assert.equal(unauthCreate.status, 401);

    const authHeader = `Basic ${Buffer.from(`owner:${adminPassWithColon}`).toString("base64")}`;

    const createdRes = await invokeApp(app, {
      method: "POST",
      url: "/api/products",
      headers: { Authorization: authHeader },
      body: {
        sku: "JUM-BS-99",
        category: "bedsheet",
        productType: "Bedsheet",
        itemGroup: "King Size",
        title: "Royal Crimson Bedsheet",
        price: "2100",
        quantity: "5",
        color: "Crimson",
        fabric: "Twill Cotton",
        care: { wash: "Cold wash", iron: "Warm iron" },
        imageUrl: "https://cdn.example.com/bed.jpg",
      },
    });
    assert.equal(createdRes.status, 201);
    assert.equal(createdRes.json().product.id, "JUM-BS-99");
    assert.equal(createdRes.json().sheetPush.synced, true);

    const dupRes = await invokeApp(app, {
      method: "POST",
      url: "/api/products",
      headers: { Authorization: authHeader },
      body: {
        sku: "JUM-BS-99",
        category: "bedsheet",
        title: "Duplicate",
        price: "2100",
        imageUrl: "https://cdn.example.com/bed.jpg",
      },
    });
    assert.equal(dupRes.status, 409);

    const updatedRes = await invokeApp(app, {
      method: "PUT",
      url: "/api/products/JUM-BS-99",
      headers: { Authorization: authHeader },
      body: { price: "1950", quantity: 0 },
    });
    assert.equal(updatedRes.status, 200);
    assert.equal(updatedRes.json().product.priceAmount, 1950);
    assert.equal(updatedRes.json().product.inStock, false);

    // Reload fresh SQLite store instance to prove disk persistence
    const reloadedStore = createProductStore({ dbPath });
    await reloadedStore.loadFromDisk();
    const persisted = reloadedStore.getProductById("JUM-BS-99");
    assert.equal(persisted.priceAmount, 1950);
    assert.equal(persisted.inStock, false);
    reloadedStore.close();

    const deletedRes = await invokeApp(app, {
      method: "DELETE",
      url: "/api/products/JUM-BS-99",
      headers: { Authorization: authHeader },
    });
    assert.equal(deletedRes.status, 200);
    assert.equal(deletedRes.json().deleted.id, "JUM-BS-99");

    const fetchAfterDelete = await invokeApp(app, {
      url: "/api/products/JUM-BS-99",
    });
    assert.equal(fetchAfterDelete.status, 404);
    assert.deepEqual(pushedMutations.map((m) => m.action), [
      "create",
      "update",
      "delete",
    ]);
  });

  it("exposes healthcheck, sets security headers, and handles malformed JSON safely", async () => {
    const healthRes = await invokeApp(app, { url: "/health" });
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers["x-content-type-options"], "nosniff");
    assert.equal(healthRes.headers["x-frame-options"], "DENY");
    assert.equal(healthRes.headers["cache-control"], "no-store");
    const healthBody = healthRes.json();
    assert.equal(healthBody.ok, true);
    assert.equal(healthBody.productsCount, 2);

    const authHeader = `Basic ${Buffer.from(`owner:${adminPassWithColon}`).toString("base64")}`;
    const badJsonRes = await invokeApp(app, {
      method: "POST",
      url: "/api/products",
      headers: { Authorization: authHeader },
      body: "{not-valid-json",
    });
    assert.equal(badJsonRes.status, 400);
    assert.equal(badJsonRes.json().error, "Malformed JSON request body.");
  });
});
