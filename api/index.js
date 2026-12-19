const { loadConfig } = require("../src/config");
const { createProductStore } = require("../src/services/productStore");
const { createSheetsSyncService } = require("../src/services/sheetsSync");
const { createApp } = require("../src/app");

let cachedAppPromise = null;
let lastWarmSyncAttempt = 0;
let cachedSheetsSync = null;
let cachedConfig = null;

async function getApp() {
  if (!cachedAppPromise) {
    cachedAppPromise = (async () => {
      const config = loadConfig();
      const productStore = createProductStore({
        dbPath: config.paths.dbPath,
        seedJsonPath: config.paths.productsJsonPath,
      });
      await productStore.loadFromDisk();

      const sheetsSync = createSheetsSyncService({
        sheetsConfig: config.sheets,
        productStore,
      });

      if (config.sheets.webAppUrl) {
        lastWarmSyncAttempt = Date.now();
        try {
          await sheetsSync.sync();
        } catch (err) {
          console.error(`Vercel initial Sheets sync failed: ${err.message}`);
        }
      }

      cachedConfig = config;
      cachedSheetsSync = sheetsSync;
      return createApp({ config, productStore, sheetsSync });
    })();
  }

  return cachedAppPromise;
}

module.exports = async (req, res) => {
  const app = await getApp();

  // Refresh from Google Sheets opportunistically when warm instance cache expires
  if (
    cachedConfig?.sheets.webAppUrl &&
    cachedSheetsSync &&
    Date.now() - lastWarmSyncAttempt >= cachedConfig.sheets.syncIntervalMs
  ) {
    lastWarmSyncAttempt = Date.now();
    try {
      await cachedSheetsSync.sync();
    } catch (err) {
      console.error(`Vercel refresh Sheets sync failed: ${err.message}`);
    }
  }

  return app(req, res);
};
