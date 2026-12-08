const { loadConfig } = require("./config");
const { createProductStore } = require("./services/productStore");
const { createSheetsSyncService } = require("./services/sheetsSync");
const { createApp } = require("./app");

async function startServer() {
  const config = loadConfig();
  const productStore = createProductStore(config.paths.productsJsonPath);
  const loadedCount = await productStore.loadFromDisk();

  const sheetsSync = createSheetsSyncService({
    sheetsConfig: config.sheets,
    productStore,
  });

  const app = createApp({ config, productStore, sheetsSync });

  const server = app.listen(config.port, () => {
    console.log(`Server running on http://localhost:${config.port}`);
    console.log(`Loaded ${loadedCount} cached product(s) from disk.`);

    if (config.admin.usingDefaultAdminCreds) {
      console.warn(
        "WARNING: Default admin credentials (admin / admin123) are active. Set ADMIN_USER and ADMIN_PASS before production.",
      );
    } else {
      console.log("Admin auth enabled via environment variables.");
    }

    sheetsSync
      .sync()
      .then(({ count, warnings }) => {
        console.log(
          `Initial Google Sheets sync: ${count} product(s), ${warnings.length} warning(s).`,
        );
      })
      .catch((error) => {
        console.error(`Initial Google Sheets sync failed: ${error.message}`);
      });
  });

  const syncTimer = setInterval(() => {
    sheetsSync
      .sync()
      .then(({ count, warnings }) => {
        console.log(
          `Google Sheets sync: ${count} product(s), ${warnings.length} warning(s).`,
        );
      })
      .catch((error) => {
        console.error(`Google Sheets sync failed: ${error.message}`);
      });
  }, config.sheets.syncIntervalMs);

  const shutdown = () => {
    clearInterval(syncTimer);
    server.close(() => process.exit(0));
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

startServer().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
