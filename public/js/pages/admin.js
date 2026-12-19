import { el, clearNode, formatBdtPrice } from "../dom.js";
import { getConfig, getProducts } from "../api.js";
import { initSiteShell } from "../components/siteShell.js";

document.addEventListener("DOMContentLoaded", async () => {
  let currencySymbol = "৳";
  try {
    const config = await getConfig();
    currencySymbol = config.currencySymbol || "৳";
    initSiteShell({ config });
  } catch {
    initSiteShell({});
  }

  const syncButton = document.getElementById("sync-button");
  const resultArea = document.getElementById("result-area");
  const form = document.getElementById("product-crud-form");
  const formHeading = document.getElementById("form-heading");
  const submitBtn = document.getElementById("crud-submit-btn");
  const cancelBtn = document.getElementById("crud-cancel-btn");
  const crudFeedback = document.getElementById("crud-feedback");
  const tbody = document.getElementById("inventory-tbody");
  const countEl = document.getElementById("inventory-count");

  let editingId = null;

  function renderStatus({ message, isError = false, status = null, warnings = [] }) {
    if (!resultArea) return;
    clearNode(resultArea);
    resultArea.className = `admin-status-box${isError ? " is-error" : ""}`;
    resultArea.appendChild(el("p", { text: message }));

    if (status) {
      const details = [
        `Active products in SQLite: ${status.count ?? 0}`,
        status.lastSyncedAt
          ? `Last Sheet sync: ${new Date(status.lastSyncedAt).toLocaleString()}`
          : "",
        status.lastSyncError ? `Last Sheet note: ${status.lastSyncError}` : "",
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

  function resetFormMode() {
    editingId = null;
    form?.reset();
    if (form?.elements.sku) form.elements.sku.disabled = false;
    if (form?.elements.inStock) form.elements.inStock.checked = true;
    if (formHeading) formHeading.textContent = "Add New Product";
    if (submitBtn) submitBtn.textContent = "Create Product";
    if (cancelBtn) cancelBtn.hidden = true;
  }

  function populateFormForEdit(product) {
    if (!form) return;
    editingId = product.id;
    form.elements.sku.value = product.sku || product.id;
    form.elements.sku.disabled = true;
    form.elements.title.value = product.title || "";
    form.elements.price.value = product.price || "";
    form.elements.category.value = product.category || "dresses";
    form.elements.productType.value = product.productType || "";
    form.elements.itemGroup.value = product.itemGroup || "";
    form.elements.quantity.value =
      product.quantity !== null && product.quantity !== undefined
        ? String(product.quantity)
        : "";
    form.elements.color.value = product.color || "";
    form.elements.fabric.value = product.fabric || "";
    form.elements.careWash.value = product.care?.wash || "";
    form.elements.careIron.value = product.care?.iron || "";
    form.elements.badge.value = product.badge || "";
    form.elements.imageUrl.value = product.imageUrl || "";
    form.elements.description.value = product.description || "";
    form.elements.inStock.checked = product.inStock !== false;
    form.elements.featured.checked = Boolean(product.featured);

    if (formHeading) formHeading.textContent = `Edit Product (${product.sku})`;
    if (submitBtn) submitBtn.textContent = "Save Changes";
    if (cancelBtn) cancelBtn.hidden = false;
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function loadInventory() {
    if (!tbody) return;
    try {
      const { products } = await getProducts();
      if (countEl) countEl.textContent = String(products.length);
      clearNode(tbody);

      if (!products.length) {
        tbody.appendChild(
          el("tr", {}, [
            el("td", { colspan: "6", text: "No products in database yet." }),
          ]),
        );
        return;
      }

      products.forEach((product) => {
        const stockText = product.inStock
          ? typeof product.quantity === "number"
            ? `In Stock (${product.quantity})`
            : "In Stock"
          : "Out of Stock";

        const editBtn = el("button", {
          type: "button",
          className: "btn btn-outline",
          text: "Edit",
          onClick: () => populateFormForEdit(product),
        });

        const deleteBtn = el("button", {
          type: "button",
          className: "btn btn-subtle",
          text: "Delete",
          onClick: async () => {
            if (!window.confirm(`Delete "${product.title}" (${product.sku})?`)) {
              return;
            }
            const res = await fetch(
              `/api/products/${encodeURIComponent(product.id)}`,
              { method: "DELETE" },
            );
            const data = await res.json();
            if (res.ok) {
              crudFeedback.textContent = `Deleted ${product.sku}${data.sheetPush?.note ? ` (${data.sheetPush.note})` : ""}.`;
              if (editingId === product.id) resetFormMode();
              await loadInventory();
              await refreshSyncStatus();
            } else {
              crudFeedback.textContent = data.error || "Delete failed.";
            }
          },
        });

        tbody.appendChild(
          el("tr", {}, [
            el("td", { text: product.sku || product.id }),
            el("td", {}, [
              el("a", {
                href: product.href,
                target: "_blank",
                text: product.title,
              }),
            ]),
            el("td", {
              text: [product.categoryLabel, product.itemGroup]
                .filter(Boolean)
                .join(" · "),
            }),
            el("td", { text: formatBdtPrice(product, currencySymbol) }),
            el("td", { text: stockText }),
            el("td", {}, [
              el("div", { className: "admin-row-actions" }, [editBtn, deleteBtn]),
            ]),
          ]),
        );
      });
    } catch (error) {
      console.error(error);
    }
  }

  async function safeParseResponse(response) {
    const text = await response.text();
    try {
      return { data: JSON.parse(text), rawText: text };
    } catch {
      return { data: null, rawText: text };
    }
  }

  async function refreshSyncStatus() {
    try {
      const statusRes = await fetch("/api/sync-status", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (statusRes.ok) {
        const { data: status } = await safeParseResponse(statusRes);
        if (status) {
          renderStatus({
            message: "Database status loaded.",
            status,
            warnings: status.warnings,
          });
        }
      }
    } catch {
      // Ignore initial status error
    }
  }

  cancelBtn?.addEventListener("click", resetFormMode);

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    submitBtn.disabled = true;
    crudFeedback.textContent = "Saving...";

    const elements = form.elements;
    const payload = {
      sku: elements.sku.value.trim(),
      title: elements.title.value.trim(),
      price: elements.price.value.trim(),
      category: elements.category.value,
      productType: elements.productType.value.trim(),
      itemGroup: elements.itemGroup.value.trim(),
      quantity: elements.quantity.value.trim(),
      color: elements.color.value.trim(),
      fabric: elements.fabric.value.trim(),
      care: {
        wash: elements.careWash.value.trim(),
        iron: elements.careIron.value.trim(),
      },
      badge: elements.badge.value.trim(),
      imageUrl: elements.imageUrl.value.trim(),
      description: elements.description.value.trim(),
      inStock: elements.inStock.checked,
      featured: elements.featured.checked,
    };

    try {
      const url = editingId
        ? `/api/products/${encodeURIComponent(editingId)}`
        : "/api/products";
      const method = editingId ? "PUT" : "POST";

      const response = await fetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();

      if (!response.ok) {
        crudFeedback.textContent = data.error || "Save failed.";
      } else {
        const sheetNote = data.sheetPush?.note ? ` (${data.sheetPush.note})` : "";
        crudFeedback.textContent = `${editingId ? "Updated" : "Created"} ${data.product.sku}${sheetNote}.`;
        resetFormMode();
        await loadInventory();
        await refreshSyncStatus();
      }
    } catch (error) {
      console.error(error);
      crudFeedback.textContent = "Network error while saving product.";
    } finally {
      submitBtn.disabled = false;
    }
  });

  async function runSheetSync({ isAuto = false } = {}) {
    if (syncButton) syncButton.disabled = true;
    renderStatus({
      message: isAuto
        ? "Refreshing latest catalog from Google Sheets..."
        : "Syncing products from Google Sheets...",
    });

    try {
      const response = await fetch("/api/sync-products", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });
      const { data, rawText } = await safeParseResponse(response);
      if (response.ok && data) {
        renderStatus({
          message: data.message,
          isError: false,
          status: data.status,
          warnings: data.warnings,
        });
        await loadInventory();
      } else {
        const detail =
          data?.error ||
          (rawText ? rawText.slice(0, 180) : "") ||
          "Sync failed. Please try again.";
        renderStatus({
          message: `HTTP ${response.status}: ${detail}`,
          isError: true,
          status: data?.status,
          warnings: data?.warnings,
        });
      }
    } catch (error) {
      console.error(error);
      renderStatus({
        message: isAuto
          ? `Could not auto-sync from Google Sheets (${error.message}); showing cached catalog.`
          : `Sync failed (${error.message}). Please check the server logs.`,
        isError: true,
      });
    } finally {
      if (syncButton) syncButton.disabled = false;
    }
  }

  syncButton?.addEventListener("click", () => runSheetSync({ isAuto: false }));

  await loadInventory();
  await runSheetSync({ isAuto: true });
});
