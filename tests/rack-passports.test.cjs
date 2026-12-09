const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const sections = ["model", "description", "drawings"];
const labels = ["3D-модель", "Описание", "Чертежи"];

for (const name of ["index.html", "review/r09/index.html"]) {
  test(`${name} publishes three showroom sections and public documents`, () => {
    const file = path.join(root, name);
    const markup = fs.readFileSync(file, "utf8");
    const html = name === "index.html"
      ? markup.slice(markup.indexOf('id="app"'), markup.indexOf('<dialog id="dialog">'))
      : markup;
    const tabs = [...html.matchAll(/href="([^"]+)" data-rack-tab="([^"]+)">([^<]+)<\/a>/g)];
    const hrefs = name === "index.html" ? ["#storage", "#storage/description", "#storage/drawings"] : sections.map(key => `#${key}`);
    assert.deepEqual(tabs.map(match => match[1]), hrefs);
    assert.deepEqual(tabs.map(match => match[2]), sections);
    assert.deepEqual(tabs.map(match => match[3]), labels);
    const panels = [...html.matchAll(/data-rack-panel="([^"]+)"/g)];
    assert.deepEqual(panels.map(match => match[1]), sections);

    for (const [i, panel] of panels.entries()) {
      const markup = html.slice(panel.index, panels[i + 1]?.index ?? html.length);
      if (panel[1] === "model") continue;
      assert.doesNotMatch(markup, /href="[^"]*(?:\.zip\b|LEN-R10-REVIEW\.pdf|r10-load\.pdf)/i);
      const files = [...markup.matchAll(/href="([^"#?]+\.(?:pdf|step))(?:[?#][^"]*)?"/gi)];
      assert.ok(files.some(match => match[1].endsWith(".pdf")), `No PDF in ${panel[1]}`);
      if (panel[1] === "description") assert.ok(files.some(match => /(?:SP|Specification)\.pdf$/i.test(match[1])));
      for (const href of new Set(files.map(match => match[1]))) {
        assert.ok(fs.statSync(path.resolve(path.dirname(file), href)).size > 0, href);
      }
    }
  });
}
