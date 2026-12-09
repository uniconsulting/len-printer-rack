(() => {
  const markSource = new URL("assets/4416e581725fcc55de.svg", document.currentScript.src).href;
  const motion = matchMedia("(prefers-reduced-motion: no-preference)");
  const instances = new WeakMap();
  const revealDelay = 160;

  // Keep the live message outside the busy region so assistive technology
  // can announce it while the region is still waiting for its replacement.
  function lenLoadIndicator(host) {
    if (instances.has(host)) return instances.get(host);
    const announcement = document.createElement("span");
    announcement.className = "len-loading-announcement";
    announcement.setAttribute("role", "status");
    announcement.setAttribute("aria-atomic", "true");
    host.after(announcement);

    let active;
    let timer;
    let frame;
    let indicator;
    let reveal;
    motion.addEventListener("change", () => {
      if (!motion.matches) reveal?.cancel();
    });

    function cancel() {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      active = undefined;
      indicator?.remove();
      indicator = undefined;
      reveal?.cancel();
      reveal = undefined;
      host.removeAttribute("aria-busy");
      announcement.textContent = "";
    }

    function show(message) {
      indicator = document.createElement("div");
      indicator.className = "len-loading";
      indicator.setAttribute("aria-hidden", "true");
      const card = document.createElement("div");
      card.className = "len-loading__card";
      const mark = document.createElement("img");
      mark.src = markSource;
      mark.className = "len-loading__mark";
      mark.alt = "";
      mark.width = mark.height = 36;
      const label = document.createElement("span");
      label.textContent = message;
      card.append(mark, label);
      indicator.append(card);
      host.append(indicator);
      announcement.textContent = message;
    }

    function start(message) {
      cancel();
      const ticket = {};
      active = ticket;
      host.setAttribute("aria-busy", "true");
      timer = setTimeout(() => {
        frame = requestAnimationFrame(() => {
          if (active === ticket && host.isConnected) show(message);
        });
      }, revealDelay);

      return (surface) => {
        if (active !== ticket) return;
        const shown = indicator?.getClientRects().length > 0;
        cancel();
        if (shown && motion.matches && surface?.getClientRects().length) {
          reveal = surface.animate([{ opacity: 0.82 }, { opacity: 1 }], {
            duration: 180,
            easing: "cubic-bezier(.16, 1, .3, 1)",
          });
        }
      };
    }

    const instance = { start, cancel };
    instances.set(host, instance);
    return instance;
  }

  window.lenLoadIndicator = lenLoadIndicator;
})();
