const authHash = new URLSearchParams(window.location.hash.slice(1));
const authQuery = new URLSearchParams(window.location.search);
if (
  (authHash.get("type") === "recovery" ||
    authQuery.get("type") === "recovery") &&
  !window.location.pathname.endsWith("/admin.html")
) {
  const adminUrl = new URL("admin.html", window.location.href);
  const recoveryParams = new URLSearchParams(window.location.hash.slice(1));
  authQuery.forEach((value, key) => recoveryParams.set(key, value));
  adminUrl.searchParams.set("v", "20261212-3");
  adminUrl.hash = recoveryParams.toString();
  window.location.replace(adminUrl.href);
}

const filterButtons = document.querySelectorAll(".filter-button");
const productCards = document.querySelectorAll(".product-card");
const searchInput = document.querySelector("#catalog-search");
const emptyState = document.querySelector("#empty-state");
const menuToggle = document.querySelector(".menu-toggle");
const primaryNav = document.querySelector("#primary-nav");
let activeFilter = "tout";

function normalizeText(value) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr");
}

if (searchInput && emptyState) {
  function updateCatalog() {
    const query = normalizeText(searchInput.value.trim());
    let visibleCount = 0;

    productCards.forEach((card) => {
      const matchesCategory = activeFilter === "tout" || card.dataset.category === activeFilter;
      const matchesSearch = !query || normalizeText(`${card.dataset.search} ${card.textContent}`).includes(query);
      const visible = matchesCategory && matchesSearch;
      card.hidden = !visible;
      if (visible) visibleCount += 1;
    });

    emptyState.hidden = visibleCount > 0;
  }

  filterButtons.forEach((button) => {
    button.addEventListener("click", () => {
      activeFilter = button.dataset.filter;
      filterButtons.forEach((filterButton) => {
        const selected = filterButton === button;
        filterButton.classList.toggle("is-active", selected);
        filterButton.setAttribute("aria-pressed", String(selected));
      });
      updateCatalog();
    });
  });

  document.querySelectorAll("[data-filter-link]").forEach((link) => {
    link.addEventListener("click", () => {
      const matchingButton = document.querySelector(`[data-filter="${link.dataset.filterLink}"]`);
      if (matchingButton) matchingButton.click();
    });
  });

  searchInput.addEventListener("input", updateCatalog);
}

if (menuToggle && primaryNav) {
  menuToggle.addEventListener("click", () => {
    const expanded = menuToggle.getAttribute("aria-expanded") === "true";
    menuToggle.setAttribute("aria-expanded", String(!expanded));
    menuToggle.querySelector(".sr-only").textContent = expanded ? "Ouvrir le menu" : "Fermer le menu";
    primaryNav.classList.toggle("is-open", !expanded);
  });

  primaryNav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      menuToggle.setAttribute("aria-expanded", "false");
      menuToggle.querySelector(".sr-only").textContent = "Ouvrir le menu";
      primaryNav.classList.remove("is-open");
    });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && primaryNav.classList.contains("is-open")) {
      menuToggle.setAttribute("aria-expanded", "false");
      menuToggle.querySelector(".sr-only").textContent = "Ouvrir le menu";
      primaryNav.classList.remove("is-open");
      menuToggle.focus();
    }
  });
}

const currentYear = document.querySelector("#current-year");
if (currentYear) currentYear.textContent = new Date().getFullYear();
