import { getConfig, getProducts } from "../api.js";
import { el, clearNode, createSafeImage } from "../dom.js";
import { initSiteShell } from "../components/siteShell.js";
import { createProductCard } from "../components/productCard.js";

const HERO_SLIDES = [
  {
    badge: "New Collection",
    title: "Timeless unstitched fabrics & everyday elegance.",
    desc: "Explore Jomjom, Jaypuri, Marshal, Coco, Ethics, Patel, Pakistani Inspired, and Rang Pasand collections alongside Chinese bags and crisp bedsheets.",
    primaryText: "Shop Dress & Unstitched",
    primaryHref: "dresses.html",
    secondaryText: "Explore Bags",
    secondaryHref: "bags.html",
    image:
      "https://images.unsplash.com/photo-1512436991641-6745cdb1723f?auto=format&fit=crop&w=1200&q=80",
    imageAlt: "JUM COLLECTION curated dresses and textiles",
  },
  {
    badge: "Signature Carryalls",
    title: "Structured Chinese bags built for daily polish.",
    desc: "Clean silhouettes, practical compartments, and rich tones crafted to complement both traditional and modern outfits.",
    primaryText: "Shop Chinese Bags",
    primaryHref: "bags.html?category=bags&itemGroup=Chinese",
    secondaryText: "Browse Bedsheets",
    secondaryHref: "dresses.html?category=bedsheet",
    image:
      "https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=1200&q=80",
    imageAlt: "JUM COLLECTION structured handbags",
  },
  {
    badge: "Home & Living",
    title: "Breathable cotton bedsheets & refined accessories.",
    desc: "Soft weaves and understated patterns designed to bring calm warmth to your home and wardrobe.",
    primaryText: "Shop Bedsheets",
    primaryHref: "dresses.html?category=bedsheet",
    secondaryText: "View Accessories",
    secondaryHref: "dresses.html?category=accessories",
    image:
      "https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?auto=format&fit=crop&w=1200&q=80",
    imageAlt: "JUM COLLECTION soft cotton bedsheets",
  },
];

function initHeroSlider() {
  const stage = document.getElementById("hero-stage");
  if (!stage) return;

  let index = 0;
  let timer = null;

  function render() {
    const slide = HERO_SLIDES[index];
    clearNode(stage);

    const dots = el(
      "div",
      { className: "hero-dots", role: "tablist", "aria-label": "Hero slides" },
      HERO_SLIDES.map((_, i) =>
        el("button", {
          type: "button",
          className: `hero-dot${i === index ? " is-active" : ""}`,
          "aria-label": `Slide ${i + 1}`,
          onClick: () => {
            index = i;
            render();
            resetTimer();
          },
        }),
      ),
    );

    const controls = el("div", { className: "hero-slider-controls" }, [
      el("button", {
        type: "button",
        className: "hero-arrow-btn",
        "aria-label": "Previous slide",
        text: "‹",
        onClick: () => {
          index = (index - 1 + HERO_SLIDES.length) % HERO_SLIDES.length;
          render();
          resetTimer();
        },
      }),
      dots,
      el("button", {
        type: "button",
        className: "hero-arrow-btn",
        "aria-label": "Next slide",
        text: "›",
        onClick: () => {
          index = (index + 1) % HERO_SLIDES.length;
          render();
          resetTimer();
        },
      }),
    ]);

    stage.appendChild(
      el("div", { className: "container hero-shell" }, [
        el("div", { className: "hero-copy" }, [
          el("span", { className: "hero-pill", text: slide.badge }),
          el("h1", { className: "hero-title", text: slide.title }),
          el("p", { className: "hero-desc", text: slide.desc }),
          el("div", { className: "hero-actions" }, [
            el("a", {
              href: slide.primaryHref,
              className: "btn btn-primary",
              text: slide.primaryText,
            }),
            el("a", {
              href: slide.secondaryHref,
              className: "btn btn-outline",
              text: slide.secondaryText,
            }),
          ]),
          controls,
        ]),
        el("div", { className: "hero-media-frame" }, [
          createSafeImage(slide.image, slide.imageAlt, "hero-media-img"),
        ]),
      ]),
    );
  }

  function resetTimer() {
    if (timer) clearInterval(timer);
    timer = setInterval(() => {
      index = (index + 1) % HERO_SLIDES.length;
      render();
    }, 5500);
  }

  render();
  resetTimer();
}

document.addEventListener("DOMContentLoaded", async () => {
  initHeroSlider();

  let config = { currencySymbol: "৳", whatsappNumber: "8801719133076", taxonomy: [] };
  try {
    config = await getConfig();
  } catch (err) {
    console.error(err);
  }

  const shell = initSiteShell({ config });
  const currencySymbol = config.currencySymbol || "৳";

  // Wire direct WhatsApp CTA
  const waBtn = document.getElementById("home-whatsapp-cta");
  if (waBtn) {
    waBtn.href = `https://wa.me/${config.whatsappNumber || "8801719133076"}?text=${encodeURIComponent("Hello JUM COLLECTION! I would like to inquire about an order.")}`;
  }

  // Render Unstitched Fabrics group cards
  const groupMount = document.getElementById("unstitched-groups-grid");
  if (groupMount) {
    const dressTax = (config.taxonomy || []).find((t) => t.slug === "dresses");
    const groups = dressTax?.itemGroups || [
      "Jomjom",
      "Marshal",
      "Coco",
      "Ethics",
      "Jaypuri",
      "Pakistani Inspired",
      "Patel",
      "Rang Pasand",
    ];
    clearNode(groupMount);
    groups.forEach((group) => {
      groupMount.appendChild(
        el("a", {
          href: `dresses.html?category=dresses&itemGroup=${encodeURIComponent(group)}`,
          className: "group-chip-card",
        }, [
          el("span", { text: group }),
          el("span", { className: "category-tile-arrow", text: "→" }),
        ]),
      );
    });
  }

  // Load products for New Arrivals + Category Counts
  const arrivalsMount = document.getElementById("new-arrivals-grid");
  const filterMount = document.getElementById("arrivals-filter-pills");
  const categoryMount = document.getElementById("category-cards-grid");

  try {
    const { products, categories } = await getProducts();

    // Render Category Overview Tiles
    if (categoryMount) {
      clearNode(categoryMount);
      const countMap = new Map(categories.map((c) => [c.slug, c.count]));
      const taxonomyList = config.taxonomy?.length
        ? config.taxonomy
        : [
            { slug: "dresses", label: "Dress", description: "Unstitched fabrics & outfits" },
            { slug: "bags", label: "Bag", description: "Chinese bags & carryalls" },
            { slug: "bedsheet", label: "Bedsheet", description: "Soft cotton bedsheets" },
            { slug: "accessories", label: "Accessories", description: "Curated accents" },
          ];

      taxonomyList.forEach((cat) => {
        const count = countMap.get(cat.slug) || 0;
        const href =
          cat.slug === "bags"
            ? "bags.html"
            : `dresses.html?category=${encodeURIComponent(cat.slug)}`;

        categoryMount.appendChild(
          el("a", { href, className: "category-tile" }, [
            el("div", { className: "category-tile-top" }, [
              el("h3", { text: cat.label }),
              el("span", { className: "category-tile-arrow", text: "↗" }),
            ]),
            el("p", { className: "section-subtitle", text: cat.description }),
            el("p", {
              className: "category-tile-count",
              text: `${count} ${count === 1 ? "ITEM" : "ITEMS"}`,
            }),
          ]),
        );
      });
    }

    // Render Featured / New Arrivals with filter pills
    let activeFilter = "all";
    const filterOptions = [
      { slug: "all", label: "All" },
      { slug: "dresses", label: "Dress" },
      { slug: "bags", label: "Bag" },
      { slug: "bedsheet", label: "Bedsheet" },
      { slug: "accessories", label: "Accessories" },
    ];

    function renderArrivals() {
      if (!arrivalsMount) return;
      clearNode(arrivalsMount);

      const featured = products.filter((p) => p.featured);
      const source = featured.length ? featured : products;
      const filtered =
        activeFilter === "all"
          ? source
          : source.filter((p) => p.category === activeFilter);

      if (!filtered.length) {
        arrivalsMount.appendChild(
          el("div", { className: "state-box" }, [
            el("h3", { text: "No items in this category yet" }),
            el("p", {
              text: "Try another filter or browse all items in our collection.",
            }),
          ]),
        );
        return;
      }

      filtered.slice(0, 8).forEach((product) => {
        arrivalsMount.appendChild(
          createProductCard(product, {
            currencySymbol,
            onAddedToBag: () => shell.openDrawer(),
          }),
        );
      });
    }

    if (filterMount) {
      clearNode(filterMount);
      filterOptions.forEach((opt) => {
        const pill = el("button", {
          type: "button",
          className: `filter-pill${opt.slug === activeFilter ? " is-active" : ""}`,
          text: opt.label,
          onClick: () => {
            activeFilter = opt.slug;
            filterMount
              .querySelectorAll(".filter-pill")
              .forEach((b) => b.classList.remove("is-active"));
            pill.classList.add("is-active");
            renderArrivals();
          },
        });
        filterMount.appendChild(pill);
      });
    }

    renderArrivals();
  } catch (error) {
    console.error(error);
    if (arrivalsMount) {
      clearNode(arrivalsMount);
      arrivalsMount.appendChild(
        el("div", { className: "state-box" }, [
          el("h3", { text: "Unable to load products right now" }),
          el("p", { text: "Please refresh the page in a moment." }),
        ]),
      );
    }
  }
});
