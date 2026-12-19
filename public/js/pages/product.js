import { getConfig, getProductById, getProducts } from "../api.js";
import { el, clearNode, createSafeImage, formatBdtPrice } from "../dom.js";
import { addToBag } from "../cartStore.js";
import { initSiteShell } from "../components/siteShell.js";
import { createProductCard } from "../components/productCard.js";
import { initZoomModal } from "../components/zoomModal.js";

function buildSingleProductWhatsAppUrl(
  whatsappNumber,
  product,
  { size = "", qty = 1, currencySymbol = "৳" } = {},
) {
  const details = [
    product.whatsappText || `Hi, I would like to order ${product.title}.`,
    `Product: ${product.title}`,
    `SKU: ${product.sku || product.id}`,
    size ? `Size: ${size}` : "",
    product.color ? `Color: ${product.color}` : "",
    `Quantity: ${qty}`,
    `Unit Price: ${formatBdtPrice(product, currencySymbol)}`,
    `Link: ${location.origin}/${product.href}`,
  ]
    .filter(Boolean)
    .join("\n");

  const num = String(whatsappNumber || "").replace(/[^\d]/g, "");
  return num
    ? `https://wa.me/${num}?text=${encodeURIComponent(details)}`
    : `https://wa.me/?text=${encodeURIComponent(details)}`;
}

document.addEventListener("DOMContentLoaded", async () => {
  const params = new URLSearchParams(location.search);
  const productId = params.get("id");

  let config = { currencySymbol: "৳", whatsappNumber: "8801719133076" };
  try {
    config = await getConfig();
  } catch (err) {
    console.error(err);
  }

  const shell = initSiteShell({ config });
  const zoomModal = initZoomModal();
  const currencySymbol = config.currencySymbol || "৳";
  const whatsappNumber = config.whatsappNumber || "8801719133076";

  const pdpMount = document.getElementById("pdp-mount");
  const relatedMount = document.getElementById("pdp-related-grid");
  if (!pdpMount) return;

  if (!productId) {
    clearNode(pdpMount);
    pdpMount.appendChild(
      el("div", { className: "state-box" }, [
        el("h3", { text: "Product not specified" }),
        el("p", { text: "Please select an item from our collections." }),
        el("a", { href: "dresses.html", className: "btn btn-primary", text: "Browse Collections" }),
      ]),
    );
    return;
  }

  try {
    const product = await getProductById(productId);
    if (!product) {
      clearNode(pdpMount);
      pdpMount.appendChild(
        el("div", { className: "state-box" }, [
          el("h3", { text: "Product not found" }),
          el("p", { text: "This item may have been removed or renamed." }),
          el("a", { href: "dresses.html", className: "btn btn-primary", text: "Back to Store" }),
        ]),
      );
      return;
    }

    document.title = `JUM COLLECTION — ${product.title}`;
    clearNode(pdpMount);

    const categoryHref =
      product.category === "bags"
        ? "bags.html"
        : `dresses.html?category=${encodeURIComponent(product.category || "dresses")}`;

    const breadcrumbs = el("nav", { className: "breadcrumbs", "aria-label": "Breadcrumb" }, [
      el("a", { href: "index.html", text: "Home" }),
      el("span", { text: "/" }),
      el("a", { href: categoryHref, text: product.categoryLabel || "Collection" }),
      product.itemGroup ? el("span", { text: "/" }) : null,
      product.itemGroup
        ? el("a", {
            href: `${categoryHref.split("?")[0]}?category=${encodeURIComponent(product.category)}&itemGroup=${encodeURIComponent(product.itemGroup)}`,
            text: product.itemGroup,
          })
        : null,
      el("span", { text: "/" }),
      el("span", { text: product.title }),
    ]);

    // Gallery
    const images = product.images?.length ? product.images : [product.imageUrl];
    let activeImage = images[0];
    const stageImg = createSafeImage(activeImage, product.title, "pdp-stage-img");
    stageImg.addEventListener("click", () => zoomModal.open(stageImg.src, product.title, stageImg));

    const thumbsContainer = el(
      "div",
      { className: "pdp-thumbs" },
      images.map((src, idx) => {
        const thumbBtn = el(
          "button",
          {
            type: "button",
            className: `pdp-thumb-btn${idx === 0 ? " is-active" : ""}`,
            "aria-label": `View image ${idx + 1}`,
            onClick: () => {
              activeImage = src;
              stageImg.src = src;
              thumbsContainer
                .querySelectorAll(".pdp-thumb-btn")
                .forEach((b) => b.classList.remove("is-active"));
              thumbBtn.classList.add("is-active");
            },
          },
          [createSafeImage(src, `${product.title} view ${idx + 1}`)],
        );
        return thumbBtn;
      }),
    );

    const stage = el("div", { className: "pdp-stage" }, [
      stageImg,
      product.badge
        ? el("span", { className: "product-badge", text: product.badge })
        : null,
      el("button", {
        type: "button",
        className: "pdp-zoom-hint",
        text: "Zoom",
        onClick: () => zoomModal.open(stageImg.src, product.title),
      }),
    ]);

    const gallery = el("div", { className: "pdp-gallery" }, [
      thumbsContainer,
      stage,
    ]);

    // Purchase state
    let selectedSize = product.sizes?.[0] || "";
    let qty = 1;
    const maxQty =
      typeof product.quantity === "number" && product.quantity > 0
        ? product.quantity
        : null;

    const feedbackEl = el("p", { className: "pdp-feedback" });
    const qtyDisplay = el("span", { text: String(qty) });
    const waDirectBtn = el("a", {
      href: buildSingleProductWhatsAppUrl(whatsappNumber, product, {
        size: selectedSize,
        qty,
        currencySymbol,
      }),
      target: "_blank",
      rel: "noopener noreferrer",
      className: "btn btn-outline",
      text: "Order Now via WhatsApp",
    });

    function refreshPurchaseLinks() {
      qtyDisplay.textContent = String(qty);
      waDirectBtn.href = buildSingleProductWhatsAppUrl(whatsappNumber, product, {
        size: selectedSize,
        qty,
        currencySymbol,
      });
    }

    let sizeSection = null;
    if (product.sizes?.length) {
      const tilesWrap = el(
        "div",
        { className: "size-tiles" },
        product.sizes.map((sizeVal, idx) => {
          const btn = el("button", {
            type: "button",
            className: `size-tile${idx === 0 ? " is-active" : ""}`,
            text: sizeVal,
            onClick: () => {
              selectedSize = sizeVal;
              tilesWrap
                .querySelectorAll(".size-tile")
                .forEach((b) => b.classList.remove("is-active"));
              btn.classList.add("is-active");
              refreshPurchaseLinks();
            },
          });
          return btn;
        }),
      );
      sizeSection = el("div", { className: "size-selector" }, [
        el("strong", { text: "Select Size / Variant" }),
        tilesWrap,
      ]);
    }

    const stockText = product.inStock
      ? maxQty !== null
        ? `In Stock (${maxQty} available)`
        : "In Stock"
      : "Out of Stock";

    const specsItems = [
      { label: "Product Type", val: product.productType || product.categoryLabel },
      { label: "Item Group", val: product.itemGroup },
      { label: "Color", val: product.color },
      { label: "Fabric", val: product.fabric },
    ].filter((s) => s.val);

    const addToBagBtn = el("button", {
      type: "button",
      className: "btn btn-primary",
      text: product.inStock ? "Add to Cart" : "Out of Stock",
      disabled: !product.inStock,
      onClick: () => {
        const res = addToBag(product, { qty, size: selectedSize });
        if (res.ok) {
          feedbackEl.textContent = res.reason || "Added to your cart.";
          shell.openDrawer();
        } else {
          feedbackEl.textContent = res.reason || "Could not add item.";
        }
      },
    });

    const plusBtn = el("button", {
      type: "button",
      "aria-label": "Increase quantity",
      text: "+",
      disabled: !product.inStock || (maxQty !== null && qty >= maxQty),
      onClick: () => {
        if (maxQty === null || qty < maxQty) {
          qty += 1;
          refreshPurchaseLinks();
          plusBtn.disabled = maxQty !== null && qty >= maxQty;
        }
      },
    });

    const minusBtn = el("button", {
      type: "button",
      "aria-label": "Decrease quantity",
      text: "−",
      disabled: !product.inStock,
      onClick: () => {
        if (qty > 1) {
          qty -= 1;
          refreshPurchaseLinks();
          plusBtn.disabled = maxQty !== null && qty >= maxQty;
        }
      },
    });

    const careLines = [
      product.care?.wash ? `Wash: ${product.care.wash}` : "",
      product.care?.iron ? `Iron: ${product.care.iron}` : "",
      product.care?.note || "",
    ].filter(Boolean);

    const infoCol = el("div", { className: "pdp-info" }, [
      el("p", {
        className: "eyebrow",
        text: [product.productType, product.itemGroup].filter(Boolean).join(" · ") || product.categoryLabel,
      }),
      el("h1", { className: "pdp-title", text: product.title }),
      el("div", { className: "pdp-sku-row" }, [
        el("span", { text: `SKU: ${product.sku || product.id}` }),
        el("span", { text: "·" }),
        el("span", {
          className: `product-card-stock${product.inStock ? "" : " product-card-stock--out"}`,
          text: stockText,
        }),
      ]),
      el("div", {
        className: "pdp-price",
        text: formatBdtPrice(product, currencySymbol),
      }),
      specsItems.length
        ? el(
            "div",
            { className: "pdp-specs-grid" },
            specsItems.map((spec) =>
              el("div", { className: "spec-pill" }, [
                el("strong", { text: spec.label }),
                el("span", { text: spec.val }),
              ]),
            ),
          )
        : null,
      sizeSection,
      el("div", { className: "pdp-purchase-row" }, [
        el("div", { className: "qty-stepper" }, [minusBtn, qtyDisplay, plusBtn]),
        addToBagBtn,
        waDirectBtn,
      ]),
      feedbackEl,
      el("ul", { className: "pdp-trust-list" }, [
        el("li", { text: config.deliveryNote || "Inside Dhaka 2–3 days · Nationwide 3–5 days · Cash on Delivery available" }),
        el("li", { text: "Direct order confirmation & support via WhatsApp" }),
        el("li", { text: config.exchangeNote || "7-day easy exchange policy" }),
      ]),
      el("div", { className: "pdp-accordions" }, [
        el("details", { className: "pdp-accordion", open: true }, [
          el("summary", { text: "Description & Specifications" }),
          el("div", { className: "pdp-accordion-body" }, [
            el("p", { text: product.description }),
            product.meta?.length
              ? el(
                  "ul",
                  {},
                  product.meta.map((line) => el("li", { text: line })),
                )
              : null,
          ]),
        ]),
        el("details", { className: "pdp-accordion" }, [
          el("summary", { text: "Fabric & Care Instructions" }),
          el("div", { className: "pdp-accordion-body" }, [
            product.fabric ? el("p", { text: `Fabric: ${product.fabric}` }) : null,
            product.color ? el("p", { text: `Color: ${product.color}` }) : null,
            careLines.length
              ? el(
                  "ul",
                  {},
                  careLines.map((c) => el("li", { text: c })),
                )
              : el("p", {
                  text: "Gentle hand wash or dry clean recommended. Iron on low/medium heat.",
                }),
          ]),
        ]),
        el("details", { className: "pdp-accordion" }, [
          el("summary", { text: "Delivery & Exchange" }),
          el("div", { className: "pdp-accordion-body" }, [
            el("p", {
              text: "Orders are confirmed via WhatsApp. Inside Dhaka delivery takes 2–3 days; outside Dhaka takes 3–5 days. Unused items with tags qualify for our 7-day exchange policy.",
            }),
          ]),
        ]),
      ]),
    ]);

    pdpMount.appendChild(breadcrumbs);
    pdpMount.appendChild(el("div", { className: "pdp-grid" }, [gallery, infoCol]));

    // Related Products
    if (relatedMount) {
      const { products } = await getProducts({ category: product.category });
      const related = products.filter((item) => item.id !== product.id).slice(0, 4);
      clearNode(relatedMount);
      if (related.length) {
        related.forEach((rel) => {
          relatedMount.appendChild(
            createProductCard(rel, {
              currencySymbol,
              onAddedToBag: () => shell.openDrawer(),
            }),
          );
        });
      } else {
        document.getElementById("pdp-related-section")?.remove();
      }
    }
  } catch (error) {
    console.error(error);
    clearNode(pdpMount);
    pdpMount.appendChild(
      el("div", { className: "state-box" }, [
        el("h3", { text: "Unable to load product" }),
        el("p", { text: "Please try again in a moment." }),
      ]),
    );
  }
});
