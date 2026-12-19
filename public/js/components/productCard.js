import { el, createSafeImage, formatBdtPrice } from "../dom.js";
import { addToBag } from "../cartStore.js";

/**
 * Render a 4:5 portrait product card with stock guardrails and Add-to-Bag action.
 */
export function createProductCard(
  product,
  { currencySymbol = "৳", onAddedToBag } = {},
) {
  const detailHref =
    product.href || `product.html?id=${encodeURIComponent(product.id)}`;
  const primaryImg = createSafeImage(
    product.imageUrl,
    product.title,
    "product-card-img",
  );

  // Secondary image hover swap when multiple images exist
  if (Array.isArray(product.images) && product.images.length > 1) {
    const primarySrc = product.images[0];
    const hoverSrc = product.images[1];
    primaryImg.addEventListener("mouseenter", () => {
      primaryImg.src = hoverSrc;
    });
    primaryImg.addEventListener("mouseleave", () => {
      primaryImg.src = primarySrc;
    });
  }

  let badgeNode = null;
  if (!product.inStock) {
    badgeNode = el("span", {
      className: "product-badge product-badge--muted",
      text: "Out of Stock",
    });
  } else if (product.badge) {
    badgeNode = el("span", {
      className: "product-badge",
      text: product.badge,
    });
  }

  const mediaLink = el(
    "a",
    { href: detailHref, className: "product-card-media" },
    [primaryImg, badgeNode],
  );

  const metaParts = [product.itemGroup || product.productType, product.fabric]
    .filter(Boolean)
    .join(" · ");

  const stockLabel = product.inStock
    ? typeof product.quantity === "number"
      ? `${product.quantity} in stock`
      : "In stock"
    : "Sold out";

  const addButton = el("button", {
    type: "button",
    className: "btn btn-primary",
    text: product.inStock ? "Add to Cart" : "Out of Stock",
    disabled: !product.inStock,
    onClick: () => {
      const result = addToBag(product, {
        qty: 1,
        size: product.sizes?.[0] || "",
      });
      if (result.ok && typeof onAddedToBag === "function") {
        onAddedToBag(product, result);
      }
    },
  });

  return el("article", { className: "product-card" }, [
    mediaLink,
    el("div", { className: "product-card-body" }, [
      metaParts
        ? el("div", { className: "product-card-meta", text: metaParts })
        : null,
      el("h3", { className: "product-card-title" }, [
        el("a", { href: detailHref, text: product.title }),
      ]),
      el("div", { className: "product-card-price-row" }, [
        el("span", {
          className: "product-card-price",
          text: formatBdtPrice(product, currencySymbol),
        }),
        el("span", {
          className: `product-card-stock${product.inStock ? "" : " product-card-stock--out"}`,
          text: stockLabel,
        }),
      ]),
      el("div", { className: "product-card-actions" }, [addButton]),
    ]),
  ]);
}
