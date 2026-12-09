document.addEventListener("DOMContentLoaded", () => {
  const catalog = document.querySelector("#catalog");
  const search = catalog.querySelector("#catalog-search");
  const searchForm = search.form;
  const searchStatus = catalog.querySelector("#catalog-search-status");
  const empty = catalog.querySelector("#catalog-empty");
  const hero = catalog.querySelector(".library-hero");
  const nav = catalog.querySelector(".library-nav");
  const sections = [...catalog.querySelectorAll(".library-section")];
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

  const views = hero.querySelector(".library-hero-views");
  const exterior = hero.querySelector(".library-hero-image");
  const cutaway = hero.querySelector(".library-cutaway-image");
  const passport = hero.querySelector(".library-hero-model");
  const slider = views.querySelector('input[type="range"]');
  const values = hero.querySelectorAll('[data-reading="value"]');
  const labels = hero.querySelectorAll('[data-reading="name"]');
  const endpoints = [...views.querySelectorAll("button")];
  const searchToggle = catalog.querySelector(".library-search-toggle");
  const narrowHeader = matchMedia("(max-width: 800px)");
  let animation = 0;
  let lastReading = null;

  function showHeroViews() {
    if (cutaway.naturalWidth) views.hidden = false;
  }
  cutaway.addEventListener("load", showHeroViews, { once: true });
  showHeroViews();
  function showCut(position, section = position >= 50) {
    const view = position === 0 ? "outside" : position === 100 ? "section" : "compare";
    slider.value = String(position);
    slider.setAttribute("aria-valuetext", position === 0 ? "Вид снаружи" :
      position === 100 ? "Полный разрез" : `Открыто ${position}% разреза`);
    hero.style.setProperty("--cut", `${position}%`);
    hero.dataset.view = view;
    for (const button of endpoints) {
      button.setAttribute("aria-pressed", String(button.dataset.heroView === view));
    }
    if (section !== lastReading) {
      lastReading = section;
      const readings = section ? [["0,66", "Толщина ребра"], ["6", "Диаметр слива"]] :
        [["60", "Высота горшка"], ["60", "Диаметр чаши"]];
      readings.forEach(([value, name], i) => { values[i].textContent = value; labels[i].textContent = name; });
      exterior.setAttribute("aria-hidden", String(section));
      cutaway.setAttribute("aria-hidden", String(!section));
      passport.dataset.build = section ? "ribs" : "graded";
      const url = new URL(passport.href);
      url.searchParams.set("build", passport.dataset.build);
      passport.href = url.href;
    }
  }
  slider.addEventListener("input", () => { cancelAnimationFrame(animation); showCut(slider.valueAsNumber); });
  views.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-hero-view]");
    if (!button) return;
    cancelAnimationFrame(animation);
    const end = button.dataset.heroView === "section" ? 100 : 0;
    const start = slider.valueAsNumber;
    if (reduceMotion.matches || end === start) { showCut(end); return; }
    showCut(start, end === 100);
    const began = performance.now();
    const duration = 180 + Math.abs(end - start) * 2.8;
    function advance(now) {
      const t = Math.min(1, (now - began) / duration);
      showCut(Math.round(start + (end - start) * (1 - (1 - t) ** 3)), end === 100);
      if (t < 1) animation = requestAnimationFrame(advance);
    }
    animation = requestAnimationFrame(advance);
  });
  showCut(0);

  const normalize = (text) => text.toLocaleLowerCase("ru").replaceAll("ё", "е");
  const entries = [...catalog.querySelectorAll("[data-search]")].map((card) => ({
    card,
    text: normalize([
      card.closest("section").querySelector("h2").textContent,
      ...[...card.querySelectorAll("h3, p")].map((element) => element.textContent),
      card.dataset.search,
    ].join(" ")),
  }));

  function filterCatalog() {
    const terms = normalize(search.value).match(/[\p{L}\p{N}]+/gu) ?? [];
    let matches = 0;
    for (const { card, text } of entries) {
      card.hidden = !terms.every((term) => text.includes(term));
      if (!card.hidden) matches++;
    }
    for (const section of sections) {
      section.hidden = !section.querySelector("[data-search]:not([hidden])");
    }
    hero.hidden = terms.length > 0;
    empty.hidden = matches > 0;
    searchStatus.textContent = terms.length ? `Результатов поиска: ${matches}.` : "";
  }

  function syncCatalogRoute(navigate = false) {
    if (catalog.hidden) return;
    document.title = "Библиотека моделей · Лён Лаб";
    const section = sections.find(({ id }) => location.hash === `#${id}`);
    for (const link of nav.querySelectorAll("a")) {
      if (section && link.hash === location.hash) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
    const target = section ?? (navigate ? catalog : null);
    if (!target || target.hidden) return;
    if (navigate) section?.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start", behavior: navigate && !reduceMotion.matches ? "smooth" : "auto" });
  }

  function setSearch(open) {
    searchForm.hidden = !open && narrowHeader.matches;
    searchToggle.setAttribute("aria-expanded", String(!searchForm.hidden));
    searchToggle.setAttribute("aria-label", open ? "Закрыть поиск" : "Открыть поиск");
    searchToggle.querySelector("use").setAttribute("href", open ? "catalog-icons.svg#close" : "catalog-icons.svg#search");
  }
  function syncSearchLayout() {
    searchToggle.hidden = !narrowHeader.matches;
    setSearch(!narrowHeader.matches || !!search.value || searchForm.contains(document.activeElement));
  }
  function closeSearch() {
    search.value = "";
    filterCatalog();
    setSearch(false);
    searchToggle.focus();
  }
  syncSearchLayout();
  narrowHeader.addEventListener("change", syncSearchLayout);
  searchToggle.addEventListener("click", () => {
    if (searchForm.hidden) { setSearch(true); search.focus(); }
    else closeSearch();
  });
  search.addEventListener("keydown", event => {
    if (event.key === "Escape" && narrowHeader.matches) {
      event.preventDefault();
      closeSearch();
    }
  });
  empty.querySelector("button").addEventListener("click", () => {
    search.value = "";
    filterCatalog();
    search.focus();
  });
  searchForm.addEventListener("submit", (event) => {
    event.preventDefault();
    filterCatalog();
  });
  search.addEventListener("input", filterCatalog);
  catalog.addEventListener("click", (event) => {
    const link = event.target.closest(".library-nav a, .library-brand, .library-hero-link, .library-footer a");
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey ||
      event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    search.value = "";
    filterCatalog();
    if (narrowHeader.matches) setSearch(false);
    if (link.classList.contains("library-hero-link")) {
      for (const kind of ["variant", "build"]) {
        const radio = catalog.querySelector(`input[name="shelf-${kind}"][value="${passport.dataset[kind]}"]:enabled`);
        if (radio && !radio.checked) radio.click();
      }
    }
    if (link.hash !== location.hash) history.pushState(null, "", link.hash);
    syncCatalogRoute(true);
    if (link.hash === "#catalog") catalog.querySelector(".library-brand").focus({preventScroll:true});
  });
  window.addEventListener("hashchange", () => syncCatalogRoute());
  window.addEventListener("pageshow", (event) => {
    if (event.persisted || !sections.some(({ id }) => location.hash === `#${id}`)) return;
    requestAnimationFrame(() => syncCatalogRoute());
  });
  filterCatalog();
  syncCatalogRoute();
});
