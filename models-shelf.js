(() => {
  const article = document.querySelector(".models-shelf");
  const spec = window.lenDionkModel;
  if (!article || !spec) return;

  const { assetPath, variants, builds, defaultBuild, modelProject } = spec;
  const lettering = article.querySelector(".models-shelf-variants");
  const construction = article.querySelector(".models-shelf-builds");
  const photo = article.querySelector("#shelf-photo");
  const stage = article.querySelector(".models-shelf-stage");
  const sceneLoading = window.lenLoadIndicator?.(stage);
  const angles = article.querySelector(".models-shelf-angle");
  const angleButtons = [...angles.querySelectorAll("button")];
  const interactiveButton = angles.querySelector('[data-shelf-view="interactive"]');
  const viewport = article.querySelector("#shelf-viewport");
  const viewStatus = article.querySelector(".models-shelf-view-status");
  const catalog = article.closest("#catalog");
  const passport = document.querySelector("#catalog-model");
  const rows = [...construction.querySelectorAll("[data-shelf-build]")].map((row) => ({
    key: row.dataset.shelfBuild,
    radio: row.querySelector("input"),
    name: row.querySelector(".models-shelf-build-name"),
    compare: row.querySelector(".models-shelf-compare"),
    mass: row.querySelector("[data-estimate-mass]"),
    time: row.querySelector("[data-estimate-time]"),
  }));
  const estimates = article.querySelector(".models-shelf-estimates");
  const selectedMass = estimates.querySelector("[data-selected-mass]");
  const selectedTime = estimates.querySelector("[data-selected-time]");
  const letteringNote = article.querySelector("#shelf-lettering-note");
  const buildNote = article.querySelector("#shelf-build-note");
  const estimateSource = article.querySelector("#shelf-estimate-source");
  const ribsNote = article.querySelector("#shelf-ribs-note");
  const cta = article.querySelector(".models-shelf-cta");
  const download = article.querySelector(".models-shelf-download");
  const descriptions = {
    gyroid: "Заполнение 10% по всей высоте.",
    graded: "У дна и борта заполнение плотнее.",
    ribs: "Борт опирается на рёбра внутри корпуса.",
  };
  const mass = new Intl.NumberFormat("ru", { maximumFractionDigits: 2 });
  const durationUnits = ["hour", "minute", "second"].map((unit) =>
    new Intl.NumberFormat("ru", { style: "unit", unit, unitDisplay: "long" }),
  );
  const motion = matchMedia("(prefers-reduced-motion: no-preference)");
  let canvas = viewport.querySelector("canvas");
  let view = "cover";
  let still = "cover";
  let photoTransition;
  let viewer;
  let request;
  let requestedVariant;
  let loadedVariant;
  let onScreen = !("IntersectionObserver" in window);

  function renderPhoto(variant) {
    const source = `${assetPath}/preview/${variant}-${still}.webp`;
    photo.alt = still === "top" ? `Вид горшка сверху. ${variants[variant].note} В центре чаши слив.` : variants[variant].alt;
    if (photo.getAttribute("src") !== source) {
      photoTransition?.cancel();
      photo.src = source;
    }
  }

  function showViewer(ready) {
    viewport.hidden = !ready;
    photo.hidden = ready;
    viewer?.setVisible(ready);
  }

  function cancelRequest() {
    request?.abort();
    sceneLoading?.cancel();
    request = undefined;
    requestedVariant = undefined;
  }

  function syncViewButtons() {
    for (const button of angleButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.shelfView === view));
    }
  }

  function restoreStill(message) {
    const returnFocus = viewport.contains(document.activeElement);
    cancelRequest();
    view = still;
    syncViewButtons();
    showViewer(false);
    viewStatus.textContent = message;
    if (returnFocus) interactiveButton.focus({ preventScroll: true });
  }

  function resetViewer() {
    viewer?.dispose();
    viewer = undefined;
    loadedVariant = undefined;
    const replacement = canvas.cloneNode(true);
    canvas.replaceWith(replacement);
    canvas = replacement;
  }

  async function syncViewer() {
    const obscured = passport?.open || catalog?.hidden || article.hidden;
    if (view !== "interactive" || obscured || document.hidden || !onScreen) {
      if (request) viewStatus.textContent = "";
      cancelRequest();
      if (view !== "interactive" || obscured) showViewer(false);
      else viewer?.setVisible(false);
      return;
    }

    const variant = lettering.querySelector("input:checked").value;
    if (requestedVariant === variant) return;
    cancelRequest();
    if (viewer && loadedVariant === variant) {
      showViewer(true);
      viewStatus.textContent = "";
      return;
    }

    showViewer(false);
    if (location.protocol === "file:") {
      restoreStill("Для 3D-просмотра откройте каталог как сайт. Изображения доступны здесь.");
      return;
    }
    viewStatus.textContent = "";
    const finishLoading = sceneLoading?.start("Загружаем 3D-модель…");
    const load = new AbortController();
    const { signal } = load;
    request = load;
    requestedVariant = variant;

    try {
      if (!viewer) {
        const { createModelViewer } = await import("./model-viewer.js?v=studio1");
        if (signal.aborted) return;
        viewer = createModelViewer(canvas, () => {
          if (view === "interactive") restoreStill("3D-просмотр прерван. Можно попробовать ещё раз.");
          resetViewer();
        }, { wheelRequiresFocus: true });
      }
      if (!viewer) {
        restoreStill("3D-просмотр недоступен в этом браузере. Можно выбрать ракурс.");
        return;
      }
      await viewer.setMesh(`${assetPath}/preview/${variant}.glb`, signal);
      if (signal.aborted) return;
      loadedVariant = variant;
      showViewer(true);
      finishLoading?.(viewport);
      viewStatus.textContent = "";
    } catch {
      if (!signal.aborted) restoreStill("Не удалось загрузить 3D-модель. Попробуйте ещё раз.");
    } finally {
      if (request === load) {
        request = undefined;
        requestedVariant = undefined;
      }
    }
  }

  function showTime(time, timeValue) {
    const [hours, minutes, seconds] = timeValue.split(":").map(Number);
    time.dateTime = `PT${hours}H${minutes}M${seconds}S`;
    time.textContent = timeValue;
    time.setAttribute("aria-label", [hours, minutes, seconds]
      .map((value, index) => durationUnits[index].format(value)).join(" "));
  }

  function renderComparison(variant, build) {
    for (const row of rows) {
      const estimate = builds[row.key].estimates[variant];
      row.radio.disabled = !estimate;
      row.compare.hidden = !estimate || row.key === build;
      row.radio.removeAttribute("aria-describedby");
      if (row.key === "ribs") {
        ribsNote.hidden = Boolean(estimate);
        if (!estimate) row.radio.setAttribute("aria-describedby", ribsNote.id);
      }
      if (row.compare.hidden) continue;

      row.radio.setAttribute("aria-describedby", row.compare.id);
      const [grams, time] = estimate;
      row.mass.textContent = `${mass.format(grams)} г`;
      showTime(row.time, time);
    }

    const [grams, time] = builds[build].estimates[variant];
    selectedMass.textContent = mass.format(grams);
    showTime(selectedTime, time);
  }

  function render() {
    const variant = lettering.querySelector("input:checked").value;
    let build = construction.querySelector("input:checked").value;
    const changedBuild = !builds[build].estimates[variant];
    if (changedBuild) {
      build = defaultBuild;
      construction.querySelector(`input[value="${build}"]`).checked = true;
    }

    renderComparison(variant, build);
    const letteringText = variants[variant].note;
    const buildText = changedBuild
      ? `Выбрана конструкция «${builds[build].label}». ${descriptions[build]}`
      : descriptions[build];
    if (letteringNote.textContent !== letteringText) letteringNote.textContent = letteringText;
    if (buildNote.textContent !== buildText) buildNote.textContent = buildText;
    cta.dataset.variant = variant;
    cta.dataset.build = build;
    cta.href = `?${new URLSearchParams({ model: "len-dionk", variant, build })}#models`;
    const project = modelProject(variant, build);
    download.href = project.href;
    download.download = project.filename;
    renderPhoto(variant);
    syncViewer();
  }

  photo.addEventListener("load", () => {
    if (!motion.matches || photo.hidden) return;
    photoTransition?.cancel();
    photoTransition = photo.animate([{ opacity: 0.64 }, { opacity: 1 }], { duration: 150, easing: "ease-out" });
  });

  lettering.addEventListener("change", render);
  construction.addEventListener("change", render);
  for (const button of angleButtons) {
    button.addEventListener("click", () => {
      view = button.dataset.shelfView;
      if (view !== "interactive") still = view;
      viewStatus.textContent = "";
      syncViewButtons();
      renderPhoto(lettering.querySelector("input:checked").value);
      syncViewer();
    });
  }
  for (const button of viewport.querySelectorAll("[data-shelf-camera]")) {
    button.addEventListener("click", () => viewer?.camera(button.dataset.shelfCamera));
  }
  if ("IntersectionObserver" in window) {
    const screenObserver = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      syncViewer();
    });
    screenObserver.observe(stage);
  }
  const layerObserver = new MutationObserver(syncViewer);
  for (const element of [article, catalog, passport]) {
    if (element) layerObserver.observe(element, { attributeFilter: ["hidden", "open"] });
  }
  document.addEventListener("visibilitychange", syncViewer);

  for (const row of rows) row.name.textContent = builds[row.key].label;
  ribsNote.textContent = builds.ribs.restriction;
  render();
  estimates.hidden = false;
  estimateSource.hidden = false;
  angles.hidden = false;
  lettering.hidden = false;
  construction.hidden = false;
})();
