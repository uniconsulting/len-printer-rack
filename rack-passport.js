// The rack model and its engineering documents share a linkable set of tabs.
(() => {
  const tabsByRoot = new WeakMap();
  const storageRoute = /^#storage(?:\/|$)/;
  const descriptionAliases = new Set(["spec", "checks", "calculations", "placement", "setup"]);
  const modelAliases = new Set(["assembly", "printers", "loads", "decks", "default"]);
  const modelViews = new Set(["all", "edge", "middle", "explode"]);

  function canonicalHash(hash, storage) {
    const [section, nested] = (storage ? hash.slice(9) : hash.slice(1)).split("/");
    if (!storage && (section === "placement" || section === "printers")) return "#" + section;
    if (!storage && section === "model" && nested === "printers") return "#printers";
    if (descriptionAliases.has(section)) return storage ? "#storage/description" : "#description";
    if (modelAliases.has(section) || (section === "model" && nested)) {
      if (!storage && section === "model" && modelViews.has(nested)) return `#${nested}`;
      return storage ? "#storage" : "#model";
    }
    if (nested && section === "drawings") return storage ? "#storage/drawings" : "#drawings";
    return hash;
  }

  function getTabs(root) {
    if (tabsByRoot.has(root)) return tabsByRoot.get(root);
    const nav = root.querySelector(".rack-passport-nav");
    const tabs = [...nav.querySelectorAll("a[data-rack-tab]")].map(link => {
      const key = link.dataset.rackTab;
      const panel = root.querySelector(`[data-rack-panel="${key}"]`);
      if (!panel) throw new Error(`Missing rack passport panel: ${key}`);
      const prefix = root.id || "r10";
      link.id ||= `${prefix}-tab-${key}`;
      panel.id ||= `${prefix}-panel-${key}`;
      link.setAttribute("role", "tab");
      link.setAttribute("aria-controls", panel.id);
      return { key, link, panel };
    });
    nav.setAttribute("role", "tablist");
    tabsByRoot.set(root, tabs);
    return tabs;
  }

  function sync() {
    const storage = storageRoute.test(location.hash);
    const root = document.querySelector(storage ? "#app.rack-passport" : "body.rack-passport");
    if (!root || root.hidden) return;
    const tabs = getTabs(root);
    const canonical = canonicalHash(location.hash, storage);
    if (canonical !== location.hash) history.replaceState(history.state, "", canonical);
    const fragment = location.hash.slice(1);
    const target = document.getElementById(fragment);
    const key = storage ? fragment.split("/")[1] : fragment;
    const selected = tabs.find(item => item.key === key)
      || (target && tabs.find(item => item.panel.contains(target)))
      || tabs[0];
    const changed = selected.key !== root.dataset.rackSection;
    for (const { link, panel, key } of tabs) {
      const active = selected.key === key;
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", link.id);
      panel.hidden = !active;
      link.tabIndex = active ? 0 : -1;
      link.setAttribute("aria-selected", String(active));
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    root.dataset.rackSection = selected.key;
    if (changed) root.dispatchEvent(new CustomEvent("rack-panel-change", {
      bubbles: true, detail: { panel: selected.key },
    }));
    return selected;
  }

  function navigate(link) {
    // Keep the tab strip in place. Native fragment scrolling would skip it on activation.
    const oldURL = location.href;
    if (link.hash !== location.hash) {
      history.pushState(history.state, "", link.href);
      window.dispatchEvent(new HashChangeEvent("hashchange", { oldURL, newURL: location.href }));
    }
    sync();
    link.focus({ preventScroll: true });
  }

  document.addEventListener("click", event => {
    const link = event.target.closest(".rack-passport-nav a[data-rack-tab]");
    if (!link || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey ||
        event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(link);
  });
  document.addEventListener("keydown", event => {
    const link = event.target.closest(".rack-passport-nav a[data-rack-tab]");
    if (!link || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const tabs = getTabs(link.closest(".rack-passport"));
    const i = tabs.findIndex(item => item.link === link);
    const index = { ArrowRight: (i+1) % tabs.length, ArrowLeft: (i-1+tabs.length) % tabs.length,
      Home: 0, End: tabs.length-1, " ": i }[event.key];
    if (index === undefined) return;
    event.preventDefault();
    navigate(tabs[index].link);
  });
  document.addEventListener("DOMContentLoaded", sync);
  window.addEventListener("pageshow", sync);
  window.addEventListener("hashchange", () => requestAnimationFrame(() => {
    const current = sync();
    const target = document.getElementById(location.hash.slice(1));
    if (current && target && target !== current.panel && current.panel.contains(target) &&
        !current.link.matches(":focus") && !current.panel.hidden) {
      target.scrollIntoView({ block: "start" });
    }
  }));
})();
