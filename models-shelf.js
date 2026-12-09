(() => {
  const article = document.querySelector(".models-shelf");
  const spec = window.lenDionkModel;
  if (!article || !spec) return;

  const { variants, builds, defaultBuild, modelProject } = spec;
  const lettering = article.querySelector(".models-shelf-variants");
  const construction = article.querySelector(".models-shelf-builds");
  const photo = article.querySelector("#shelf-photo");
  const photoFrame = article.querySelector(".models-shelf-frame");
  const angles = article.querySelector(".models-shelf-angle");
  const angleButtons = [...angles.querySelectorAll("button")];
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
  let view = "cover";
  let photoTransition;

  function renderPhoto(variant) {
    const hasTop = variant === "flush";
    angles.hidden = !hasTop;
    if (!hasTop) view = "cover";
    for (const button of angleButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.shelfView === view));
    }

    const top = view === "top";
    const source = `assets/models/len-dionk/${variant}/${view}.webp`;
    photo.alt = top ? "Вид сверху. Белая надпись по краю горшка и слив на дне чаши." : variants[variant].alt;
    photoFrame.dataset.view = view;
    if (photo.getAttribute("src") !== source) {
      photoTransition?.cancel();
      photo.src = source;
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
  }

  photo.addEventListener("load", () => {
    if (!motion.matches) return;
    photoTransition?.cancel();
    photoTransition = photo.animate([{ opacity: 0.64 }, { opacity: 1 }], { duration: 150, easing: "ease-out" });
  });

  lettering.addEventListener("change", render);
  construction.addEventListener("change", render);
  for (const button of angleButtons) {
    button.addEventListener("click", () => {
      view = button.dataset.shelfView;
      renderPhoto(lettering.querySelector("input:checked").value);
    });
  }

  for (const row of rows) row.name.textContent = builds[row.key].label;
  ribsNote.textContent = builds.ribs.restriction;
  render();
  estimates.hidden = false;
  estimateSource.hidden = false;
  lettering.hidden = false;
  construction.hidden = false;
})();
