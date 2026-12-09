(() => {
  const assetPath = "assets/models/len-dionk";
  const variants = {
    engraved: {
      label: "Гравировка",
      alt: "Горшок с гравировкой, общий вид",
      note: "Буквы углублены в борт.",
      precision: "Глубина гравировки 0,6 мм.",
    },
    flush: {
      label: "Белая вставка",
      alt: "Горшок с белой вставкой, общий вид",
      note: "Белые буквы вровень с краем.",
      precision: "Белая вставка вровень с поверхностью борта.",
    },
    raised: {
      label: "Объёмные буквы",
      alt: "Горшок с объёмными белыми буквами, общий вид",
      note: "Белые буквы выступают над краем.",
      precision: "Высота букв над бортом 0,6 мм.",
    },
  };
  const builds = {
    gyroid: {
      label: "Равномерное заполнение",
      note: "Одинаковая плотность от дна до борта.",
      precision: "Гиройд 10% по всей высоте. Три периметра, по пять сплошных слоёв сверху и снизу.",
      estimates: {
        engraved: [202.72, "11:28:59"],
        flush: [201.96, "11:29:13"],
        raised: [200.37, "11:21:35"],
      },
    },
    graded: {
      label: "Облегчённая решётка",
      note: "Середина легче, решётка плотнее у дна и борта.",
      precision: "Заполнение 3,5% на высоте 4–54 мм и 7% у дна и борта. Три периметра, по пять сплошных слоёв сверху и снизу.",
      estimates: {
        engraved: [158.55, "9:13:14"],
        flush: [157.97, "9:13:49"],
        raised: [156.66, "9:06:57"],
      },
      bridge: "bridge.3mf",
    },
    ribs: {
      label: "Внутренние рёбра",
      restriction: "Только с белой вставкой",
      note: "Рёбра внутри поддерживают борт.",
      precision: "Внутри 48 камер. Под бортом рёбра толщиной 0,66 мм расходятся под углом 45°.",
      estimates: { flush: [174.81, "14:51:04"] },
      bridge: "cad-bridge.3mf",
    },
  };

  function modelProject(variant, build) {
    const folder = build === "ribs" ? "ribs" : build === "graded" ? `graded/${variant}` : variant;
    const filenamePart = build === "gyroid" ? "r2" : build;
    return { href: `${assetPath}/${folder}/model.3mf`, filename: `len-dionk-${filenamePart}-${variant}.3mf` };
  }

  window.lenDionkModel = {
    assetPath, variants, builds, modelProject,
    defaultVariant: "flush", defaultBuild: "gyroid",
    pilotVariant: "flush", pilotBuild: "graded",
  };
})();
