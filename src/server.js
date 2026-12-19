const fs = require("fs");
const path = require("path");
const { loadConfig } = require("./config");
const { createProductStore } = require("./services/productStore");
const { createSheetsSyncService } = require("./services/sheetsSync");
const { createApp } = require("./app");

function loadDotEnvIfPresent() {
  const envPath = path.resolve(__dirname, "..", ".env");
  if (
    typeof process.loadEnvFile === "function" &&
    fs.existsSync(envPath)
  ) {
    process.loadEnvFile(envPath);
  }
}

async function startServer() {
  loadDotEnvIfPresent();
  const config = loadConfig();
  const productStore = createProductStore({
    dbPath: config.paths.dbPath,
    seedJsonPath: config.paths.productsJsonPath,
  });
  const loadedCount = await productStore.loadFromDisk();

  const sheetsSync = createSheetsSyncService({
    sheetsConfig: config.sheets,
    productStore,
  });

  const app = createApp({ config, productStore, sheetsSync });
  const host = process.env.HOST || "0.0.0.0";

  const server = app.listen(config.port, host, () => {
    console.log(`Server running on http://${host}:${config.port}`);
    console.log(`Loaded ${loadedCount} product(s) from SQLite store.`);

    if (config.admin.usingDefaultAdminCreds) {
      console.warn(
        "WARNING: Default admin credentials (admin / admin123) are active. Set ADMIN_USER and ADMIN_PASS before production.",
      );
    } else {
      console.log("Admin auth enabled via environment variables.");
    }

    if (config.sheets.webAppUrl) {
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
    } else {
      console.log(
        "Google Sheets auto-sync idle (set GOOGLE_SHEETS_WEB_APP_URL to enable live two-way sync).",
      );
    }
  });

  const syncTimer = config.sheets.webAppUrl
    ? setInterval(() => {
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
      }, config.sheets.syncIntervalMs)
    : null;

  const shutdown = () => {
    if (syncTimer) clearInterval(syncTimer);
    server.close(() => {
      productStore.close();
      process.exit(0);
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

startServer().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
