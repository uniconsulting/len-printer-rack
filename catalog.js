(() => {
  const catalog = document.querySelector("#catalog");
  const dialog = catalog.querySelector("#catalog-model");
  const title = dialog.querySelector("#catalog-model-title");
  const image = dialog.querySelector("#catalog-model-image");
  const stage = image.parentElement;
  const previousImage = dialog.querySelector(".model-detail-image-previous");
  const imageError = dialog.querySelector("#catalog-image-error");
  const imageKind = dialog.querySelector("#catalog-view-kind");
  const imageOriginal = dialog.querySelector("#catalog-view-original");
  const viewport = dialog.querySelector("#catalog-model-viewport");
  const canvas = dialog.querySelector("#catalog-model-canvas");
  const viewerStatus = dialog.querySelector("#catalog-model-viewer-status");
  const lettering = dialog.querySelectorAll('input[name="model-variant"]');
  const constructions = dialog.querySelectorAll('input[name="model-construction"]');
  const letteringNote = dialog.querySelector("#catalog-variant-summary");
  const constructionNote = dialog.querySelector("#catalog-construction-summary");
  const variantPrecision = dialog.querySelector("#catalog-model-variant-precision");
  const buildPrecision = dialog.querySelector("#catalog-model-build-precision");
  const massValue = dialog.querySelector("#catalog-model-mass .model-detail-number");
  const timeValue = dialog.querySelector("#catalog-model-time");
  const spokenDuration = dialog.querySelector("#catalog-model-duration");
  const testStatus = dialog.querySelector("#catalog-model-test-status");
  const testFollowup = dialog.querySelector("#catalog-model-test-followup");
  const viewButtons = [...dialog.querySelectorAll("[data-view]")];
  const interactiveButton = dialog.querySelector('[data-view="interactive"]');
  const sectionButton = dialog.querySelector('[data-view="section"]');
  const downloadLinks = dialog.querySelectorAll("[data-file]");
  const bridgeLink = dialog.querySelector("#catalog-model-bridge");
  const samples = dialog.querySelector(".model-detail-samples");
  const specifications = dialog.querySelector("#catalog-model-specs");
  const triggerSelector = "[data-open-model], .library-model-trigger";
  const modelSlug = "len-dionk";
  const legacyHash = "#model/len-dionk";
  const motion = window.matchMedia("(prefers-reduced-motion: no-preference)");
  const formatMass = new Intl.NumberFormat("ru", { maximumFractionDigits: 2 });
  const durationUnits = ["hour", "minute", "second"].map((unit) =>
    new Intl.NumberFormat("ru", { style: "unit", unit, unitDisplay: "long" }),
  );

  const { assetPath, variants, builds, modelProject, defaultVariant, defaultBuild, pilotVariant, pilotBuild } = window.lenDionkModel;
  for (const input of lettering) input.nextElementSibling.textContent = variants[input.value].label;
  for (const input of constructions) input.nextElementSibling.textContent = builds[input.value].label;
  dialog.querySelector("#catalog-ribs-note").textContent = builds.ribs.restriction;

  const downloadSuffixes = {
    "model.stl.zip": "-stl.zip",
    "model.step": ".step",
    "sample.3mf": "-sample.3mf",
  };

  let view = "cover";
  let originTrigger;
  let imageTransition;
  let previousTransition;
  let viewerTransition;
  let viewer;
  let meshRequest;
  let interactiveVariant;

  function forgetPreviousImage() {
    previousImage.hidden = true;
    previousImage.style.removeProperty("background-image");
  }

  function stopImageTransition() {
    imageTransition?.cancel();
    previousTransition?.cancel();
    previousTransition = undefined;
    forgetPreviousImage();
  }

  function loadViewImage(source) {
    if (image.getAttribute("src") === source) return;
    imageTransition?.cancel();
    previousTransition?.cancel();
    previousTransition = undefined;

    if (dialog.open && motion.matches && viewport.hidden) {
      if (image.complete && image.naturalWidth && !image.hidden) {
        previousImage.style.backgroundImage = `url("${image.currentSrc}")`;
        previousImage.dataset.view = stage.dataset.view || "cover";
        previousImage.hidden = false;
      }
    } else {
      forgetPreviousImage();
    }
    image.src = source;
  }

  function playSceneEntrance(surface) {
    return surface.animate([
      { opacity: 0.3, transform: "translateY(8px) scale(1.022)" },
      { opacity: 1, transform: "none" },
    ], { duration: 270, easing: "cubic-bezier(.16, 1, .3, 1)" });
  }

  function setImageError(failed) {
    image.hidden = failed;
    imageError.hidden = !failed || view === "interactive";
    imageOriginal.hidden = failed || view === "interactive";
  }

  function showViewerStatus(message) {
    viewerStatus.hidden = !message;
    viewerStatus.textContent = message;
  }

  function suspendInteractive() {
    meshRequest?.abort();
    meshRequest = undefined;
    interactiveVariant = undefined;
    viewerTransition?.cancel();
    viewer?.setVisible(false);
    viewport.hidden = true;
    image.removeAttribute("aria-hidden");
    showViewerStatus("");
  }

  function showStillAfterError(message) {
    const viewerHadFocus = viewport.contains(document.activeElement);
    view = "cover";
    const { variant, construction } = selection();
    renderView(variant, construction);
    showViewerStatus(message);
    if (viewerHadFocus) interactiveButton.focus({ preventScroll: true });
  }

  async function renderInteractive(variant) {
    if (variant === interactiveVariant) return;
    suspendInteractive();
    if (location.protocol === "file:") {
      showStillAfterError("Чтобы вращать модель, откройте каталог как сайт. Ракурсы доступны ниже.");
      return;
    }
    interactiveVariant = variant;
    const request = new AbortController();
    meshRequest = request;
    showViewerStatus("Загрузка 3D-модели…");

    try {
      if (!viewer) {
        const { createModelViewer } = await import("./model-viewer.js?v=studio1");
        if (request.signal.aborted) return;
        viewer = createModelViewer(canvas, () => {
          viewer?.dispose();
          viewer = undefined;
          if (dialog.open && view === "interactive") {
            showStillAfterError("3D-просмотр прерван. Можно повторить загрузку или выбрать ракурс.");
          }
        });
      }
      if (!viewer) {
        showStillAfterError("3D-просмотр недоступен в этом браузере. Ракурсы модели доступны ниже.");
        return;
      }
      await viewer.setMesh(`${assetPath}/preview/${variant}.glb`, request.signal);
      if (request.signal.aborted) return;
      stopImageTransition();
      viewport.hidden = false;
      image.setAttribute("aria-hidden", "true");
      viewer.setVisible(true);
      if (motion.matches) viewerTransition = playSceneEntrance(viewport);
      showViewerStatus("");
    } catch {
      if (!request.signal.aborted) {
        showStillAfterError("Не удалось загрузить 3D-модель. Выберите ракурс или попробуйте ещё раз.");
      }
    }
  }

  function renderView(variant, construction) {
    if (variant !== "flush" && view === "top") view = "cover";
    for (const button of viewButtons) {
      button.hidden = button.dataset.view === "top" && variant !== "flush";
      button.setAttribute("aria-pressed", String(button.dataset.view === view));
    }

    const ribs = construction === "ribs";
    sectionButton.textContent = ribs ? "Разрез" : "Сечения";
    const views = {
      cover: [`${variant}/cover.webp`, variants[variant].alt],
      top: ["flush/top.webp", "Вид сверху. Белые буквы вровень с краем чаши."],
      bottom: ["flush/bottom.webp", "Вид снизу. Знак Льна, слив и гравировка «© 2026 Лён Лаб»."],
      section: ribs
        ? ["cad-section.webp", "Разрез корпуса с внутренними камерами и рёбрами под бортом."]
        : ["sections.webp", "Сечения трёх конструкций под бортом и на середине высоты."],
    };
    const interactive = view === "interactive";
    const [file, alt] = views[interactive ? "cover" : view];
    const source = `${assetPath}/${file}`;
    image.alt = alt;
    loadViewImage(source);
    const diagram = view === "section";
    stage.dataset.view = view;
    imageKind.textContent = interactive ? "3D-модель" : diagram ? "Схема" : "Визуализация";
    imageOriginal.href = source;
    setImageError(image.complete && image.naturalWidth === 0);
    if (interactive) renderInteractive(variant);
    else suspendInteractive();
  }

  function updateDownloads(variant, construction) {
    const baseName = `len-dionk-r2-${variant}`;
    const modelFolder = construction === "ribs" ? "ribs" : variant;
    for (const link of downloadLinks) {
      const file = link.dataset.file;
      if (file === "model.3mf") {
        const { href, filename } = modelProject(variant, construction);
        link.href = href;
        link.download = filename;
        continue;
      }
      const folder = file === "sample.3mf" ? variant : modelFolder;
      const filename = folder === "ribs" ? `len-dionk-ribs-${variant}` : baseName;
      link.href = `${assetPath}/${folder}/${file}`;
      link.download = `${filename}${downloadSuffixes[file]}`;
    }
    const bridge = builds[construction].bridge;
    bridgeLink.hidden = !bridge;
    if (bridge) {
      bridgeLink.href = `${assetPath}/${bridge}`;
      bridgeLink.download = `len-dionk-${bridge}`;
    }
  }

  function updateEstimate(mass, time) {
    const [hours, minutes, seconds] = time.split(":").map(Number);
    massValue.textContent = formatMass.format(mass);
    timeValue.textContent = time;
    timeValue.dateTime = `PT${hours}H${minutes}M${seconds}S`;
    spokenDuration.textContent = [hours, minutes, seconds]
      .map((value, index) => durationUnits[index].format(value)).join(" ");
  }

  function selection() {
    return {
      variant: dialog.querySelector('input[name="model-variant"]:checked').value,
      construction: dialog.querySelector('input[name="model-construction"]:checked').value,
    };
  }

  function renderModel() {
    const { construction } = selection();
    const ribs = construction === "ribs";
    for (const input of lettering) {
      input.disabled = ribs && input.value !== "flush";
      if (ribs) input.checked = input.value === "flush";
    }
    const { variant } = selection();
    const build = builds[construction];
    letteringNote.textContent = variants[variant].note;
    constructionNote.textContent = build.note;
    variantPrecision.textContent = variants[variant].precision;
    buildPrecision.textContent = build.precision;
    updateEstimate(...build.estimates[variant]);
    updateDownloads(variant, construction);
    renderView(variant, construction);
    const printStarted = construction === pilotBuild && variant === pilotVariant;
    const status = printStarted
      ? "Пробная печать этой конструкции началась 9 декабря 2026 года"
      : "Пробная печать ещё предстоит";
    if (testStatus.textContent !== status) testStatus.textContent = status;
    testFollowup.hidden = !printStarted;
  }

  image.addEventListener("load", () => {
    setImageError(false);
    if (!dialog.open || !motion.matches || !viewport.hidden) {
      stopImageTransition();
      return;
    }
    imageTransition = playSceneEntrance(image);
    if (!previousImage.hidden) {
      const outgoing = previousImage.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 200,
        easing: "ease-out",
      });
      previousTransition = outgoing;
      outgoing.addEventListener("finish", () => {
        if (previousTransition === outgoing) forgetPreviousImage();
      }, { once: true });
    }
  });
  image.addEventListener("error", () => {
    stopImageTransition();
    setImageError(true);
  });
  motion.addEventListener("change", () => {
    if (motion.matches) return;
    stopImageTransition();
    viewerTransition?.cancel();
  });
  dialog.addEventListener("change", (event) => {
    if (!event.target.matches("input[type=radio]")) return;
    renderModel();
    saveModelRoute();
  });
  for (const button of viewButtons) {
    button.addEventListener("click", () => {
      view = button.dataset.view === "interactive" && view === "interactive" ? "cover" : button.dataset.view;
      const { variant, construction } = selection();
      renderView(variant, construction);
    });
  }
  for (const button of dialog.querySelectorAll("[data-camera]")) {
    button.addEventListener("click", () => viewer?.camera(button.dataset.camera));
  }

  function isLegacyRoute(url) {
    return url.hash === legacyHash || url.hash.startsWith(`${legacyHash}?`);
  }

  function modelRoute(url) {
    return isLegacyRoute(url) || url.searchParams.get("model") === modelSlug;
  }

  function validSelection(requestedVariant, build) {
    const construction = Object.hasOwn(builds, build) ? build : defaultBuild;
    const variant = construction !== "ribs" && Object.hasOwn(variants, requestedVariant)
      ? requestedVariant : defaultVariant;
    return { variant, construction };
  }

  function routeSelection(url) {
    const params = isLegacyRoute(url) && url.hash.includes("?")
      ? new URLSearchParams(url.hash.slice(legacyHash.length + 1))
      : url.searchParams;
    return validSelection(params.get("variant"), params.get("build"));
  }

  function urlForSelection(url, { variant, construction }) {
    if (url.protocol === "file:" || isLegacyRoute(url)) {
      url.hash = `${legacyHash}?${new URLSearchParams({ variant, build: construction })}`;
    } else {
      url.searchParams.set("model", modelSlug);
      url.searchParams.set("variant", variant);
      url.searchParams.set("build", construction);
    }
    return url;
  }

  function saveModelRoute() {
    const url = urlForSelection(new URL(location.href), selection());
    if (url.href !== location.href) history.replaceState(history.state, "", url);
  }

  function restoreFocus() {
    if (catalog.hidden || dialog.open) return;
    const fallback = catalog.querySelector(`#models :is(${triggerSelector})`);
    const focusTarget = originTrigger?.getClientRects().length ? originTrigger : fallback;
    focusTarget?.focus({ preventScroll: focusTarget === originTrigger });
  }

  function restoreFocusAfterRoute() {
    requestAnimationFrame(() => {
      restoreFocus();
      if (document.activeElement !== originTrigger) return;
      const bounds = originTrigger.getBoundingClientRect();
      if (bounds.top < 0 || bounds.bottom > window.innerHeight) originTrigger.scrollIntoView({ block: "nearest" });
    });
  }

  function syncModelRoute() {
    const url = new URL(location.href);
    if (modelRoute(url) && !catalog.hidden) {
      const { variant, construction } = routeSelection(url);
      for (const input of constructions) input.checked = input.value === construction;
      for (const input of lettering) input.checked = input.value === variant;
      if (!dialog.open) {
        view = "cover";
        samples.open = false;
        specifications.open = false;
        viewer?.camera("reset");
      }
      renderModel();
      saveModelRoute();
      if (dialog.open) return;
      dialog.showModal();
      dialog.scrollTop = 0;
      title.focus({ preventScroll: true });
    } else if (dialog.open) {
      dialog.close();
      stopImageTransition();
      suspendInteractive();
      restoreFocus();
      restoreFocusAfterRoute();
    }
  }

  for (const trigger of catalog.querySelectorAll(`button:is(${triggerSelector})`)) trigger.disabled = false;
  catalog.addEventListener("click", (event) => {
    const trigger = event.target.closest(triggerSelector);
    if (!trigger || dialog.open || event.defaultPrevented || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
        (trigger.dataset.openModel && trigger.dataset.openModel !== modelSlug)) return;
    const url = new URL(location.href);
    const href = trigger.matches("a[href]") ? new URL(trigger.href) : null;
    if (href && (href.origin !== url.origin || href.pathname !== url.pathname ||
      (trigger.target && trigger.target !== "_self") || trigger.hasAttribute("download"))) return;
    event.preventDefault();
    originTrigger = trigger;

    if (!modelRoute(url)) {
      const defaultSelection = href && modelRoute(href) ? routeSelection(href) : {
        variant: trigger.closest(".library-hero") ? pilotVariant : defaultVariant,
        construction: trigger.closest(".library-hero") ? pilotBuild : defaultBuild,
      };
      const selected = validSelection(trigger.dataset.variant ?? defaultSelection.variant,
        trigger.dataset.build ?? defaultSelection.construction);
      const destination = href && modelRoute(href) && url.protocol !== "file:" ? href : url;
      const modelUrl = urlForSelection(destination, selected);
      history.pushState({ ...history.state, catalogModelEntry: true }, "", modelUrl);
    }
    syncModelRoute();
  });

  function dismissModel() {
    if (!dialog.open) return;
    dialog.close();
    stopImageTransition();
    suspendInteractive();
    const url = new URL(location.href);
    if (modelRoute(url)) {
      if (history.state?.catalogModelEntry) {
        window.addEventListener("popstate", restoreFocusAfterRoute, { once: true });
        history.back();
      } else {
        const oldURL = url.href;
        for (const key of ["model", "variant", "build"]) url.searchParams.delete(key);
        if (isLegacyRoute(url)) url.hash = "#models";
        if (url.protocol === "file:" && url.search !== location.search) {
          location.replace(url);
          return;
        }
        history.replaceState(history.state, "", url);
        if (url.hash !== new URL(oldURL).hash) {
          window.dispatchEvent(new HashChangeEvent("hashchange", { oldURL, newURL: url.href }));
        }
      }
    }
    restoreFocus();
  }

  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    dismissModel();
  });
  dialog.querySelector('form[method="dialog"]').addEventListener("submit", (event) => {
    event.preventDefault();
    dismissModel();
  });

  let pointerOnBackdrop = false;
  dialog.addEventListener("pointerdown", (event) => {
    pointerOnBackdrop = event.target === dialog;
  });
  dialog.addEventListener("click", (event) => {
    if (pointerOnBackdrop && event.target === dialog) dismissModel();
    pointerOnBackdrop = false;
  });

  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return;
    const controls = [...dialog.querySelectorAll('a[href], button:not([disabled]), input:checked, summary, [tabindex="0"]')]
      .filter((element) => element.getClientRects().length &&
        (element.matches("summary") || !element.closest("details:not([open])")));
    const first = controls[0];
    const last = controls.at(-1);
    if (event.shiftKey && [first, title].includes(document.activeElement)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  window.addEventListener("popstate", syncModelRoute);
  window.addEventListener("hashchange", syncModelRoute);
  syncModelRoute();
})();
