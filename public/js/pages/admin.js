import { el, clearNode } from "../dom.js";
import { getConfig } from "../api.js";
import { initSiteShell } from "../components/siteShell.js";

document.addEventListener("DOMContentLoaded", async () => {
  try {
    const config = await getConfig();
    initSiteShell({ config });
  } catch {
    initSiteShell({});
  }

  const syncButton = document.getElementById("sync-button");
  const resultArea = document.getElementById("result-area");
  if (!syncButton || !resultArea) return;

  function renderStatus({ message, isError = false, status = null, warnings = [] }) {
    clearNode(resultArea);
    resultArea.className = `admin-status-box${isError ? " is-error" : ""}`;
    resultArea.appendChild(el("p", { text: message }));

    if (status) {
      const details = [
        `Active products: ${status.count ?? 0}`,
        status.lastSyncedAt ? `Last synced: ${new Date(status.lastSyncedAt).toLocaleString()}` : "",
        status.lastSyncError ? `Last error: ${status.lastSyncError}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      if (details) {
        resultArea.appendChild(el("p", { text: details }));
      }
    }

    const warningList = warnings?.length ? warnings : status?.warnings || [];
    if (warningList.length) {
      resultArea.appendChild(
        el(
          "ul",
          { className: "admin-warnings" },
          warningList.map((w) => el("li", { text: w })),
        ),
      );
    }
  }

  try {
    const statusRes = await fetch("/api/sync-status");
    if (statusRes.ok) {
      const status = await statusRes.json();
      renderStatus({
        message: "Catalog status loaded.",
        status,
        warnings: status.warnings,
      });
    }
  } catch {
    // Ignore initial status error
  }

  syncButton.addEventListener("click", async () => {
    syncButton.disabled = true;
    renderStatus({ message: "Syncing products from Google Sheets..." });

    try {
      const response = await fetch("/api/sync-products", { method: "POST" });
      const data = await response.json();
      renderStatus({
        message: response.ok
          ? data.message
          : data.error || "Sync failed. Please try again.",
        isError: !response.ok,
        status: data.status,
        warnings: data.warnings,
      });
    } catch (error) {
      console.error(error);
      renderStatus({
        message: "Sync failed. Please check the server logs.",
        isError: true,
      });
    } finally {
      syncButton.disabled = false;
    }
  });
});
