import { el, clearNode, createSafeImage, formatBdtPrice } from "../dom.js";
import {
  subscribeBag,
  updateBagQty,
  removeFromBag,
  clearBag,
  buildBagWhatsAppUrl,
} from "../cartStore.js";

const DEFAULT_NAV = [
  {
    slug: "dresses",
    label: "Dress",
    href: "dresses.html",
    dropdownTitle: "Unstitched Fabrics",
    subLinks: [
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
    href: "bags.html",
    dropdownTitle: "Bag Collections",
    subLinks: ["Chinese"],
  },
  {
    slug: "bedsheet",
    label: "Bedsheet",
    href: "dresses.html?category=bedsheet",
    dropdownTitle: "",
    subLinks: [],
  },
  {
    slug: "accessories",
    label: "Accessories",
    href: "dresses.html?category=accessories",
    dropdownTitle: "",
    subLinks: [],
  },
];

/**
 * Render consistent white/red Header, Bag Drawer, and Footer across pages.
 */
export function initSiteShell({ config = {}, activeCategory = "" } = {}) {
  const headerMount = document.getElementById("site-header-mount");
  const footerMount = document.getElementById("site-footer-mount");
  const currencySymbol = config.currencySymbol || "৳";
  const whatsappNumber = config.whatsappNumber || "8801719133076";

  const bagCountBadge = el("span", { className: "bag-count", text: "0" });
  const bagTriggerBtn = el(
    "button",
    {
      type: "button",
      className: "icon-btn",
      "aria-label": "Open shopping cart",
    },
    ["Cart", bagCountBadge],
  );

  // Slide-over Bag Drawer
  const backdrop = el("div", { className: "drawer-backdrop", "aria-hidden": "true" });
  const drawerBody = el("div", { className: "bag-drawer-body" });
  const subtotalNode = el("span", { text: `${currencySymbol}0` });
  const noteInput = el("input", {
    type: "text",
    className: "bag-note-input",
    placeholder: "Optional delivery area / phone note...",
    "aria-label": "Delivery address or note",
  });
  const waCheckoutBtn = el("a", {
    href: "#",
    target: "_blank",
    rel: "noopener noreferrer",
    className: "btn btn-primary",
    text: "Order Cart via WhatsApp",
  });
  const clearBagBtn = el("button", {
    type: "button",
    className: "btn btn-outline",
    text: "Clear Cart",
    onClick: () => clearBag(),
  });
  const drawerCloseBtn = el("button", {
    type: "button",
    className: "drawer-close-btn",
    "aria-label": "Close shopping cart",
    text: "×",
  });

  const drawer = el(
    "aside",
    {
      className: "bag-drawer",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": "Shopping Cart",
      "aria-hidden": "true",
    },
    [
      el("div", { className: "bag-drawer-header" }, [
        el("h2", { text: "Your Shopping Cart" }),
        drawerCloseBtn,
      ]),
      drawerBody,
      el("div", { className: "bag-drawer-footer" }, [
        el("div", { className: "bag-subtotal-row" }, [
          el("span", { text: "Subtotal" }),
          subtotalNode,
        ]),
        noteInput,
        el("p", {
          className: "bag-delivery-hint",
          text:
            config.deliveryNote ||
            "Inside Dhaka 2–3 days · Outside Dhaka 3–5 days · Cash on Delivery",
        }),
        waCheckoutBtn,
        clearBagBtn,
      ]),
    ],
  );

  document.body.appendChild(backdrop);
  document.body.appendChild(drawer);

  function openDrawer() {
    backdrop.classList.add("is-open");
    drawer.classList.add("is-open");
    drawer.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    drawerCloseBtn.focus();
  }

  function closeDrawer() {
    backdrop.classList.remove("is-open");
    drawer.classList.remove("is-open");
    drawer.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    bagTriggerBtn.focus();
  }

  bagTriggerBtn.addEventListener("click", openDrawer);
  drawerCloseBtn.addEventListener("click", closeDrawer);
  backdrop.addEventListener("click", closeDrawer);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && drawer.classList.contains("is-open")) {
      closeDrawer();
    }
  });

  function updateCheckoutHref() {
    waCheckoutBtn.href = buildBagWhatsAppUrl(
      whatsappNumber,
      currencySymbol,
      noteInput.value,
    );
  }
  noteInput.addEventListener("input", updateCheckoutHref);

  subscribeBag(({ items, totalCount, subtotal }) => {
    bagCountBadge.textContent = String(totalCount);
    subtotalNode.textContent = formatBdtPrice(subtotal, currencySymbol);
    clearNode(drawerBody);

    if (!items.length) {
      waCheckoutBtn.setAttribute("aria-disabled", "true");
      waCheckoutBtn.style.pointerEvents = "none";
      waCheckoutBtn.style.opacity = "0.5";
      clearBagBtn.disabled = true;
      drawerBody.appendChild(
        el("div", { className: "state-box" }, [
          el("h3", { text: "Your cart is empty" }),
          el("p", {
            text: "Explore Dress, Unstitched Fabrics, Chinese Bags, and Bedsheets to add items.",
          }),
        ]),
      );
    } else {
      waCheckoutBtn.removeAttribute("aria-disabled");
      waCheckoutBtn.style.pointerEvents = "";
      waCheckoutBtn.style.opacity = "";
      clearBagBtn.disabled = false;

      items.forEach((item) => {
        const variantLine = [
          `SKU: ${item.sku}`,
          item.size ? `Size: ${item.size}` : "",
          item.color ? `Color: ${item.color}` : "",
        ]
          .filter(Boolean)
          .join(" · ");

        const lineTotal = (item.priceAmount || 0) * item.qty;

        drawerBody.appendChild(
          el("div", { className: "bag-item" }, [
            createSafeImage(item.imageUrl, item.title, "bag-item-img"),
            el("div", { className: "bag-item-info" }, [
              el("h3", {}, [el("a", { href: item.href, text: item.title })]),
              el("p", { className: "bag-item-sub", text: variantLine }),
              el("strong", {
                text: formatBdtPrice(lineTotal, currencySymbol),
              }),
              el("div", { className: "bag-item-controls" }, [
                el("div", { className: "qty-stepper" }, [
                  el("button", {
                    type: "button",
                    "aria-label": "Decrease quantity",
                    text: "−",
                    onClick: () => updateBagQty(item.key, -1),
                  }),
                  el("span", { text: String(item.qty) }),
                  el("button", {
                    type: "button",
                    "aria-label": "Increase quantity",
                    text: "+",
                    disabled:
                      item.maxStock !== null && item.qty >= item.maxStock,
                    onClick: () => updateBagQty(item.key, 1),
                  }),
                ]),
                el("button", {
                  type: "button",
                  className: "bag-remove-btn",
                  text: "Remove",
                  onClick: () => removeFromBag(item.key),
                }),
              ]),
            ]),
          ]),
        );
      });
    }
    updateCheckoutHref();
  });

  if (headerMount) {
    clearNode(headerMount);
    const mobileDrawer = el("div", { className: "mobile-drawer" });
    const mobileToggle = el("button", {
      type: "button",
      className: "mobile-menu-toggle",
      "aria-expanded": "false",
      "aria-label": "Toggle menu",
      text: "☰",
      onClick: () => {
        const nextOpen = !mobileDrawer.classList.contains("is-open");
        mobileDrawer.classList.toggle("is-open", nextOpen);
        mobileToggle.setAttribute("aria-expanded", String(nextOpen));
      },
    });

    const buildSearchForm = () =>
      el(
        "form",
        {
          className: "header-search",
          role: "search",
          onSubmit: (event) => {
            event.preventDefault();
            const q = event.target.querySelector("input")?.value.trim() || "";
            location.href = q
              ? `dresses.html?category=all&q=${encodeURIComponent(q)}`
              : "dresses.html?category=all";
          },
        },
        [
          el("span", { className: "header-search-icon", text: "⌕" }),
          el("input", {
            type: "search",
            placeholder: "Search Jomjom, Jaypuri, Bags...",
            "aria-label": "Search products",
          }),
        ],
      );

    const navList = el(
      "nav",
      { className: "primary-nav", "aria-label": "Main categories" },
      DEFAULT_NAV.map((item) => {
        const link = el("a", {
          href: item.href,
          className: `nav-link${activeCategory === item.slug ? " is-active" : ""}`,
          text: item.label,
        });
        if (!item.subLinks.length) {
          return el("div", { className: "nav-item" }, [link]);
        }

        const dropdown = el("div", { className: "nav-dropdown" }, [
          el("p", { className: "dropdown-heading", text: item.dropdownTitle }),
          el(
            "ul",
            { className: "dropdown-list" },
            item.subLinks.map((group) =>
              el("li", {}, [
                el("a", {
                  href: `${item.href.split("?")[0]}?category=${encodeURIComponent(item.slug)}&itemGroup=${encodeURIComponent(group)}`,
                  text: group,
                }),
              ]),
            ),
          ),
        ]);
        return el("div", { className: "nav-item" }, [link, dropdown]);
      }),
    );

    const mobileSearch = el(
      "form",
      {
        onSubmit: (event) => {
          event.preventDefault();
          const q = event.target.querySelector("input")?.value.trim() || "";
          location.href = q
            ? `dresses.html?category=all&q=${encodeURIComponent(q)}`
            : "dresses.html?category=all";
        },
      },
      [
        el("input", {
          type: "search",
          className: "bag-note-input",
          placeholder: "Search Jomjom, Jaypuri, Bags...",
          "aria-label": "Mobile search products",
        }),
      ],
    );

    mobileDrawer.appendChild(mobileSearch);
    mobileDrawer.appendChild(
      el(
        "div",
        { className: "mobile-drawer-links" },
        DEFAULT_NAV.map((item) =>
          el("a", { href: item.href, text: item.label }),
        ),
      ),
    );

    const headerBar = el("div", { className: "container header-bar" }, [
      el("div", { className: "header-left" }, [
        mobileToggle,
        el("a", { href: "index.html", className: "brand-logo" }, [
          el("span", { className: "brand-mark", text: "JUM" }),
          el("span", {
            className: "brand-wordmark",
            text: config.storeName || "JUM COLLECTION",
          }),
        ]),
        navList,
      ]),
      el("div", { className: "header-actions" }, [
        buildSearchForm(),
        bagTriggerBtn,
      ]),
    ]);

    headerMount.className = "site-header";
    headerMount.appendChild(headerBar);
    headerMount.appendChild(mobileDrawer);
  }

  if (footerMount) {
    clearNode(footerMount);
    footerMount.className = "site-footer";
    footerMount.appendChild(
      el("div", { className: "container footer-grid" }, [
        el("div", {}, [
          el("p", {
            className: "footer-brand",
            text: config.storeName || "JUM COLLECTION",
          }),
          el("p", {
            className: "footer-copy",
            text: "Refined Unstitched Fabrics, Chinese Bags, Bedsheets, and Accessories curated with warm hospitality.",
          }),
          el("p", {
            className: "footer-copy",
            text: `WhatsApp Orders: +${whatsappNumber}`,
          }),
        ]),
        el("div", {}, [
          el("p", { className: "footer-heading", text: "Shop" }),
          el("ul", { className: "footer-links" }, [
            el("li", {}, [el("a", { href: "dresses.html", text: "Dress & Unstitched" })]),
            el("li", {}, [el("a", { href: "bags.html", text: "Chinese Bags" })]),
            el("li", {}, [
              el("a", {
                href: "dresses.html?category=bedsheet",
                text: "Bedsheet",
              }),
            ]),
            el("li", {}, [
              el("a", {
                href: "dresses.html?category=accessories",
                text: "Accessories",
              }),
            ]),
          ]),
        ]),
        el("div", {}, [
          el("p", { className: "footer-heading", text: "Unstitched Groups" }),
          el(
            "ul",
            { className: "footer-links" },
            ["Jomjom", "Marshal", "Coco", "Ethics", "Jaypuri", "Pakistani Inspired", "Patel", "Rang Pasand"].map(
              (group) =>
                el("li", {}, [
                  el("a", {
                    href: `dresses.html?category=dresses&itemGroup=${encodeURIComponent(group)}`,
                    text: group,
                  }),
                ]),
            ),
          ),
        ]),
        el("div", {}, [
          el("p", { className: "footer-heading", text: "Delivery & Care" }),
          el("ul", { className: "footer-links" }, [
            el("li", { text: "Inside Dhaka 2–3 days" }),
            el("li", { text: "Nationwide 3–5 days" }),
            el("li", { text: "Cash on Delivery" }),
            el("li", { text: config.exchangeNote || "7-day easy exchange" }),
          ]),
        ]),
      ]),
    );
    footerMount.appendChild(
      el("div", { className: "footer-bottom-bar" }, [
        el("div", { className: "container footer-bottom-inner" }, [
          el("span", { text: "© 2026 JUM COLLECTION. All rights reserved." }),
          el("span", { text: "Prices in BDT (৳) · Order directly via WhatsApp" }),
        ]),
      ]),
    );
  }

  return { openDrawer, closeDrawer };
}
