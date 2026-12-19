/**
 * Accessible image zoom lightbox controller.
 */
export function initZoomModal() {
  const overlay = document.getElementById("zoomOverlay");
  const zoomImage = document.getElementById("zoomImage");
  const closeButton = document.getElementById("zoomClose");

  if (!overlay || !zoomImage || !closeButton) {
    return { open: () => {}, close: () => {} };
  }

  let lastTrigger = null;

  function open(src, alt, triggerEl = null) {
    lastTrigger = triggerEl || document.activeElement;
    zoomImage.src = src;
    zoomImage.alt = alt || "Zoomed product image";
    overlay.classList.add("visible");
    overlay.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    closeButton.focus();
  }

  function close() {
    overlay.classList.remove("visible");
    overlay.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    if (lastTrigger && typeof lastTrigger.focus === "function") {
      lastTrigger.focus();
    }
  }

  overlay.addEventListener("click", (event) => {
    if (event.target === overlay || event.target === closeButton) {
      close();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && overlay.classList.contains("visible")) {
      close();
    }
  });

  return { open, close };
}
