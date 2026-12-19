import { getConfig, getProducts } from "../api.js";
import { el, clearNode } from "../dom.js";
import { initSiteShell } from "../components/siteShell.js";
import { createProductCard } from "../components/productCard.js";

const PRICE_BRACKETS = {
  all: { label: "All Prices", min: undefined, max: undefined },
  "0-1500": { label: "Under ৳1,500", min: 0, max: 1500 },
  "1500-3000": { label: "৳1,500 – ৳3,000", min: 1500, max: 3000 },
  "3000-6000": { label: "৳3,000 – ৳6,000", min: 3000, max: 6000 },
  "6000+": { label: "Above ৳6,000", min: 6000, max: undefined },
};

document.addEventListener("DOMContentLoaded", async () => {
  const pageRoot = document.getElementById("collection-page");
  const defaultCategory = pageRoot?.dataset.defaultCategory || "all";
  const params = new URLSearchParams(location.search);

  const state = {
    category: (params.get("category") || defaultCategory).toLowerCase(),
    itemGroup: params.get("itemGroup") || "",
    q: params.get("q") || "",
    priceBracket: "all",
    inStockOnly: false,
    sort: "featured",
  };

  let config = { currencySymbol: "৳", whatsappNumber: "8801719133076", taxonomy: [] };
  try {
    config = await getConfig();
  } catch (err) {
    console.error(err);
  }

  const shell = initSiteShell({ config, activeCategory: state.category });
  const currencySymbol = config.currencySymbol || "৳";

  const titleEl = document.getElementById("collection-title");
  const descEl = document.getElementById("collection-desc");
  const breadcrumbCurrent = document.getElementById("breadcrumb-current");
  const groupChipsMount = document.getElementById("group-chips-mount");
  const gridMount = document.getElementById("collection-grid");
  const countEl = document.getElementById("collection-count");

  const searchInput = document.getElementById("filter-search");
  const priceSelect = document.getElementById("filter-price");
  const stockCheckbox = document.getElementById("filter-instock");
  const sortSelect = document.getElementById("filter-sort");

  if (searchInput) searchInput.value = state.q;
  if (priceSelect) {
    clearNode(priceSelect);
    Object.entries(PRICE_BRACKETS).forEach(([key, meta]) => {
      priceSelect.appendChild(el("option", { value: key, text: meta.label }));
    });
  }

  function updateHeaderCopy(productsForCategory) {
    const tax = (config.taxonomy || []).find((t) => t.slug === state.category);
    const label =
      state.category === "all"
        ? "All Collections"
        : tax?.label ||
          state.category.charAt(0).toUpperCase() + state.category.slice(1);

    document.title = `JUM COLLECTION — ${label}`;
    if (titleEl) {
      titleEl.textContent = state.itemGroup
        ? `${label} · ${state.itemGroup}`
        : label;
    }
    if (descEl) {
      descEl.textContent =
        tax?.description ||
        "Browse curated dresses, unstitched fabrics, Chinese bags, bedsheets, and accessories.";
    }
    if (breadcrumbCurrent) {
      breadcrumbCurrent.textContent = state.itemGroup
        ? `${label} / ${state.itemGroup}`
        : label;
    }

    if (groupChipsMount) {
      clearNode(groupChipsMount);
      const dynamicGroups = Array.from(
        new Set(
          productsForCategory
            .map((p) => p.itemGroup)
            .filter(Boolean),
        ),
      );
      const allGroups = Array.from(
        new Set([...(tax?.itemGroups || []), ...dynamicGroups]),
      );

      if (allGroups.length) {
        const allChip = el("button", {
          type: "button",
          className: `filter-pill${!state.itemGroup ? " is-active" : ""}`,
          text: `All ${label}`,
          onClick: () => {
            state.itemGroup = "";
            loadAndRender();
          },
        });
        groupChipsMount.appendChild(allChip);

        allGroups.forEach((group) => {
          const active =
            state.itemGroup.toLowerCase() === group.toLowerCase();
          groupChipsMount.appendChild(
            el("button", {
              type: "button",
              className: `filter-pill${active ? " is-active" : ""}`,
              text: group,
              onClick: () => {
                state.itemGroup = group;
                loadAndRender();
              },
            }),
          );
        });
      }
    }
  }

  function syncUrlParams() {
    const nextParams = new URLSearchParams();
    if (state.category && state.category !== defaultCategory) {
      nextParams.set("category", state.category);
    }
    if (state.itemGroup) {
      nextParams.set("itemGroup", state.itemGroup);
    }
    if (state.q) {
      nextParams.set("q", state.q);
    }
    const qs = nextParams.toString();
    const nextUrl = qs ? `${location.pathname}?${qs}` : location.pathname;
    window.history.replaceState(null, "", nextUrl);
  }

  async function loadAndRender() {
    if (!gridMount) return;
    syncUrlParams();
    clearNode(gridMount);
    gridMount.appendChild(
      el("div", { className: "state-box", text: "Loading collection..." }),
    );

    try {
      const categoryQuery = state.category === "all" ? undefined : state.category;
      const bracket = PRICE_BRACKETS[state.priceBracket] || PRICE_BRACKETS.all;

      // Load category baseline for group chips, plus filtered products
      const [categoryBaseline, filteredData] = await Promise.all([
        getProducts({ category: categoryQuery }),
        getProducts({
          category: categoryQuery,
          itemGroup: state.itemGroup || undefined,
          q: state.q || undefined,
          minPrice: bracket.min,
          maxPrice: bracket.max,
          inStock: state.inStockOnly ? "true" : undefined,
          sort: state.sort === "featured" ? undefined : state.sort,
        }),
      ]);

      updateHeaderCopy(categoryBaseline.products);
      const products = filteredData.products;

      if (countEl) {
        countEl.textContent = `${products.length} ${products.length === 1 ? "product" : "products"}`;
      }

      clearNode(gridMount);
      if (!products.length) {
        gridMount.appendChild(
          el("div", { className: "state-box" }, [
            el("h3", { text: "No matching products found" }),
            el("p", {
              text: "Try clearing one of your filters or exploring another item group.",
            }),
            el("button", {
              type: "button",
              className: "btn btn-outline",
              text: "Reset Filters",
              onClick: () => {
                state.itemGroup = "";
                state.q = "";
                state.priceBracket = "all";
                state.inStockOnly = false;
                state.sort = "featured";
                if (searchInput) searchInput.value = "";
                if (priceSelect) priceSelect.value = "all";
                if (stockCheckbox) stockCheckbox.checked = false;
                if (sortSelect) sortSelect.value = "featured";
                loadAndRender();
              },
            }),
          ]),
        );
        return;
      }

      products.forEach((product) => {
        gridMount.appendChild(
          createProductCard(product, {
            currencySymbol,
            onAddedToBag: () => shell.openDrawer(),
          }),
        );
      });
    } catch (error) {
      console.error(error);
      clearNode(gridMount);
      gridMount.appendChild(
        el("div", { className: "state-box" }, [
          el("h3", { text: "Unable to load collection" }),
          el("p", { text: "Please try again in a moment." }),
        ]),
      );
    }
  }

  let searchDebounce = null;
  searchInput?.addEventListener("input", () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      state.q = searchInput.value.trim();
      loadAndRender();
    }, 200);
  });

  priceSelect?.addEventListener("change", () => {
    state.priceBracket = priceSelect.value;
    loadAndRender();
  });

  stockCheckbox?.addEventListener("change", () => {
    state.inStockOnly = stockCheckbox.checked;
    loadAndRender();
  });

  sortSelect?.addEventListener("change", () => {
    state.sort = sortSelect.value;
    loadAndRender();
  });

  loadAndRender();
});
