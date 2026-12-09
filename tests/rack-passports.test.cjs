const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const sections = ["model", "drawings", "spec", "checks"];
const labels = ["3D-модель", "Чертежи", "Спецификация", "Проверки"];

for (const name of ["index.html", "review/r09/index.html"]) {
  test(`${name} publishes all four rack sections and their documents`, () => {
    const file = path.join(root, name);
    const html = fs.readFileSync(file, "utf8");
    const tabs = [...html.matchAll(/data-rack-tab="([^"]+)">([^<]+)<\/a>/g)];
    assert.deepEqual(tabs.map(match => match[1]), sections);
    assert.deepEqual(tabs.map(match => match[2]), labels);
    const panels = [...html.matchAll(/data-rack-panel="([^"]+)"/g)];
    assert.deepEqual(panels.map(match => match[1]), sections);

    for (const [i, panel] of panels.entries()) {
      const markup = html.slice(panel.index, panels[i + 1]?.index ?? html.length);
      if (panel[1] !== "drawings" && panel[1] !== "spec") continue;
      const files = [...markup.matchAll(/href="([^"#?]+\.(?:pdf|zip))(?:[?#][^"]*)?"/gi)];
      assert.ok(files.some(match => match[1].endsWith(".pdf")), `No PDF in ${panel[1]}`);
      if (panel[1] === "drawings") assert.ok(files.some(match => match[1].endsWith(".zip")));
      for (const href of new Set(files.map(match => match[1]))) {
        assert.ok(fs.statSync(path.resolve(path.dirname(file), href)).size > 0, href);
      }
    }
  });
}
