(() => {
  const passportPath = /\/review\/r09(?:\/index\.html)?\/?$/;
  const onPassport = passportPath.test(location.pathname);
  const catalogURL = new URL(onPassport ? "../../" : "./", location.href);
  const catalogPath = catalogURL.pathname;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const isStorage = hash => /^#storage(?:\/|$)/.test(hash);

  function isCatalog(url) {
    return url && url.origin === location.origin &&
      (url.pathname === catalogPath || url.pathname === `${catalogPath}index.html`);
  }

  function isPassport(url) {
    return url && url.origin === location.origin && passportPath.test(url.pathname);
  }

  function shouldAnimate(activation) {
    if (!activation?.from?.url || !activation.entry?.url || motion.matches) return false;
    const from = new URL(activation.from.url);
    const to = new URL(activation.entry.url);
    return (isCatalog(from) && !isStorage(from.hash) && isPassport(to)) ||
      (isPassport(from) && isCatalog(to) && !isStorage(to.hash));
  }

  window.addEventListener("pageswap", (event) => {
    if (event.viewTransition && !shouldAnimate(event.activation)) event.viewTransition.skipTransition();
  });
  window.addEventListener("pagereveal", (event) => {
    if (event.viewTransition && !shouldAnimate(window.navigation?.activation)) event.viewTransition.skipTransition();
  });

  function focusCard(id) {
    requestAnimationFrame(() => {
      const card = document.getElementById(id);
      if (!card?.getClientRects().length) return;
      card.focus({ preventScroll: true });
      card.scrollIntoView({ block: "nearest", behavior: "instant" });
    });
  }

  if (onPassport) return;
  window.addEventListener("pageshow", (event) => {
    const source = window.navigation?.activation?.from?.url;
    const fromPassport = source && isPassport(new URL(source));
    const navigationType = performance.getEntriesByType("navigation")[0]?.type;
    if (location.hash === "#rack-r10" ||
      ((event.persisted || navigationType === "back_forward") && (fromPassport || history.state?.rackCard === "rack-r10"))) {
      focusCard("rack-r10");
    }
  });

  document.addEventListener("click", (event) => {
    const card = event.target.closest("#rack-r10");
    if (!card || event.defaultPrevented || event.button !== 0 || event.metaKey ||
        event.ctrlKey || event.shiftKey || event.altKey || history.state?.rackCard === card.id) return;
    history.replaceState({ ...history.state, rackCard: card.id }, "");
  });

  window.addEventListener("hashchange", (event) => {
    const before = new URL(event.oldURL).hash;
    const after = new URL(event.newURL).hash;
    if (after === "#rack-r10") focusCard("rack-r10");
    if (after === "#rack-r1" || (isStorage(before) && ["", "#catalog", "#racks"].includes(after))) focusCard("rack-r1");
    if (!isStorage(after) || isStorage(before)) return;
    const title = document.getElementById("productTitle");
    requestAnimationFrame(() => {
      if (!isStorage(location.hash) || !title?.getClientRects().length ||
        document.getElementById("app").contains(document.activeElement)) return;
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
    });
  });
})();
