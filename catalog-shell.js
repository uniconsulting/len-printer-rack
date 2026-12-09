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

  if ("IntersectionObserver" in window) {
    const cards = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        cards.unobserve(target);
        target.classList.add("library-card-arrived");
      }
    }, { threshold: .12 });
    for (const card of catalog.querySelectorAll(".library-card--rack")) cards.observe(card);
  }

  const sectionToggle = hero.querySelector(".library-hero-section-toggle");
  const sectionToggleLabel = sectionToggle.querySelector(".library-hero-section-toggle-label");
  const exterior = hero.querySelector(".library-hero-image:not(.library-cutaway-image)");
  const illustration = exterior.closest(".library-hero-visual");
  const illustrationStatus = illustration.querySelector(".library-hero-image-status");
  const illustrationLoading = window.lenLoadIndicator?.(illustration);
  const cutaway = hero.querySelector(".library-cutaway-image");
  const passport = hero.querySelector(".library-hero-model");
  const values = hero.querySelectorAll('[data-reading="value"]');
  const labels = hero.querySelectorAll('[data-reading="name"]');
  const searchToggle = catalog.querySelector(".library-search-toggle");
  const narrowHeader = matchMedia("(max-width: 800px)");

  let exteriorPending = true;
  let finishIllustration = illustrationLoading?.start("Загружаем изображение…");
  exterior.decode().then(() => {
    exteriorPending = false;
    finishIllustration?.(exterior);
  }, () => {
    exteriorPending = false;
    finishIllustration?.();
    exterior.hidden = true;
    illustration.dataset.previewUnavailable = "";
    illustrationStatus.hidden = false;
    illustrationStatus.textContent = "Изображение горшка недоступно.";
  });

  function showSectionToggle() {
    if (cutaway.naturalWidth) sectionToggle.hidden = false;
  }
  cutaway.addEventListener("load", showSectionToggle, { once: true });
  showSectionToggle();
  sectionToggle.addEventListener("click", () => {
    const section = hero.dataset.view !== "section";
    hero.dataset.view = section ? "section" : "outside";
    if (section) illustrationLoading?.cancel();
    else if (exteriorPending) finishIllustration = illustrationLoading?.start("Загружаем изображение…");
    sectionToggle.setAttribute("aria-expanded", String(section));
    sectionToggleLabel.textContent = section ? "Закрыть разрез" : "Показать разрез";
    exterior.setAttribute("aria-hidden", String(section));
    cutaway.setAttribute("aria-hidden", String(!section));

    const readings = section ? [["0,66", "Толщина ребра"], ["6", "Диаметр слива"]] :
      [["60", "Высота горшка"], ["60", "Диаметр чаши"]];
    readings.forEach(([value, name], i) => {
      values[i].textContent = value;
      labels[i].textContent = name;
    });

    passport.dataset.build = section ? "ribs" : "graded";
    const url = new URL(passport.href);
    url.searchParams.set("build", passport.dataset.build);
    passport.href = url.href;
  });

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
