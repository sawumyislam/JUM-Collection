const path = require("path");

const DEFAULT_SPREADSHEET_ID = "12uSqLG0-5yj6Q1L_byJ_eXShnFug0Ejn_6GXLos1jho";

const ROOT_DIR = path.resolve(__dirname, "..");

const CATALOG_TAXONOMY = [
  {
    slug: "dresses",
    label: "Dress",
    navLabel: "Dress",
    description:
      "Unstitched fabrics and curated dress collections crafted for comfort and elegance.",
    productTypes: ["Unstitched Fabrics"],
    itemGroups: [
      "Jomjom",
      "Marshal",
      "Coco",
      "Ethics",
      "Jaypuri",
      "Pakistani Inspired",
      "Patel",
      "Rang Pasand",
    ],
  },
  {
    slug: "bags",
    label: "Bag",
    navLabel: "Bag",
    description:
      "Structured everyday totes, Chinese bags, and polished carryalls.",
    productTypes: ["Chinese", "Bags"],
    itemGroups: ["Chinese"],
  },
  {
    slug: "bedsheet",
    label: "Bedsheet",
    navLabel: "Bedsheet",
    description:
      "Breathable cotton and printed bedsheets for calm, inviting spaces.",
    productTypes: ["Bedsheet"],
    itemGroups: [],
  },
  {
    slug: "accessories",
    label: "Accessories",
    navLabel: "Accessories",
    description: "Thoughtful finishing pieces designed to pair with any look.",
    productTypes: ["Accessories"],
    itemGroups: [],
  },
];

/**
 * Load and normalize server configuration from environment variables.
 * @param {NodeJS.ProcessEnv} [env]
 */
function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || "development";
  const isProduction = nodeEnv === "production";
  const port = Number(env.PORT || 3000);
  const syncIntervalMs = Number(env.GOOGLE_SHEETS_SYNC_INTERVAL_MS || 300000);

  const adminUser = env.ADMIN_USER || "admin";
  const adminPass = env.ADMIN_PASS || "admin123";
  const usingDefaultAdminCreds = !env.ADMIN_USER || !env.ADMIN_PASS;

  if (isProduction && usingDefaultAdminCreds) {
    throw new Error(
      "ADMIN_USER and ADMIN_PASS must be explicitly set when NODE_ENV=production.",
    );
  }

  const whatsappNumber = String(
    env.STORE_WHATSAPP_NUMBER || "8801719133076",
  ).replace(/[^\d]/g, "");

  const defaultDbPath = env.VERCEL
    ? path.join("/tmp", "store.db")
    : path.join(ROOT_DIR, "data", "store.db");

  return {
    nodeEnv,
    isProduction,
    isVercel: Boolean(env.VERCEL),
    port: Number.isFinite(port) && port > 0 ? port : 3000,
    paths: {
      rootDir: ROOT_DIR,
      publicDir: path.join(ROOT_DIR, "public"),
      dataDir: path.join(ROOT_DIR, "data"),
      dbPath: env.SQLITE_DB_PATH || defaultDbPath,
      productsJsonPath: path.join(ROOT_DIR, "data", "products.json"),
    },
    admin: {
      user: adminUser,
      pass: adminPass,
      usingDefaultAdminCreds,
    },
    sheets: {
      spreadsheetId: env.GOOGLE_SHEETS_SPREADSHEET_ID || DEFAULT_SPREADSHEET_ID,
      webAppUrl: String(env.GOOGLE_SHEETS_WEB_APP_URL || "").trim(),
      syncIntervalMs:
        Number.isFinite(syncIntervalMs) && syncIntervalMs >= 10000
          ? syncIntervalMs
          : 300000,
      fetchTimeoutMs: Number(env.GOOGLE_SHEETS_TIMEOUT_MS || 15000),
    },
    publicConfig: {
      storeName: env.STORE_NAME || "JUM COLLECTION",
      whatsappNumber,
      currencySymbol: env.STORE_CURRENCY_SYMBOL || "৳",
      currencyCode: env.STORE_CURRENCY_CODE || "BDT",
      deliveryNote:
        "Inside Dhaka 2–3 days · Outside Dhaka 3–5 days · Cash on Delivery available",
      exchangeNote: "7-day easy exchange policy",
      taxonomy: CATALOG_TAXONOMY,
    },
  };
}

module.exports = { loadConfig, CATALOG_TAXONOMY };
