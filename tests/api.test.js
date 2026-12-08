const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs").promises;
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { Duplex } = require("node:stream");

const { loadConfig } = require("../src/config");
const { createProductStore } = require("../src/services/productStore");
const { createApp } = require("../src/app");

/**
 * Dispatch an HTTP request directly through an Express app without opening a TCP socket.
 */
function invokeApp(app, { method = "GET", url = "/", headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const socket = new Duplex({
      read() {},
      write(chunk, _enc, cb) {
        chunks.push(Buffer.from(chunk));
        cb();
      },
    });
    socket.remoteAddress = "127.0.0.1";

    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = url;
    req.headers = Object.fromEntries(
      Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]),
    );

    const res = new http.ServerResponse(req);
    res.assignSocket(socket);

    const bodyChunks = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = (chunk, encoding, cb) => {
      if (chunk) {
        bodyChunks.push(
          Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding),
        );
      }
      return origWrite(chunk, encoding, cb);
    };

    res.end = (chunk, encoding, cb) => {
      if (chunk) {
        bodyChunks.push(
          Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding),
        );
      }
      return origEnd(chunk, encoding, cb);
    };

    res.on("finish", () => {
      const text = Buffer.concat(bodyChunks).toString("utf8");
      const rawHeaders = res.getHeaders();
      resolve({
        status: res.statusCode,
        headers: rawHeaders,
        text,
        json: () => JSON.parse(text),
      });
    });

    res.on("error", reject);
    req.push(null);
    app(req, res);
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
});

describe("Express app security & catalog APIs", () => {
  let tmpDir;
  let app;
  const adminPassWithColon = "secret:pass:123";

  before(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "jum-api-"));
    const jsonPath = path.join(tmpDir, "products.json");

    const config = loadConfig({
      NODE_ENV: "production",
      ADMIN_USER: "owner",
      ADMIN_PASS: adminPassWithColon,
    });
    config.paths.productsJsonPath = jsonPath;

    const productStore = createProductStore(jsonPath);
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
    };

    app = createApp({ config, productStore, sheetsSync: mockSync });
  });

  after(async () => {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("blocks access to server source, package.json, Code.gs, and data files", async () => {
    for (const blockedPath of [
      "/src/server.js",
      "/package.json",
      "/google-apps-script/Code.gs",
      "/data/products.json",
    ]) {
      const res = await invokeApp(app, { url: blockedPath });
      assert.equal(res.status, 404, `${blockedPath} should not be served`);
    }
  });

  it("serves public storefront pages", async () => {
    for (const page of [
      "/index.html",
      "/dresses.html",
      "/bags.html",
      "/product.html",
    ]) {
      const res = await invokeApp(app, { url: page });
      assert.equal(res.status, 200, `${page} should return 200`);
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
});
