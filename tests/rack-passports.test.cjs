const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const sections = ["model", "description", "drawings"];
const labels = ["3D-модель", "Описание", "Чертежи"];

test("the library, model dialog and archive pages use the Lab wordmark", () => {
  const logo = fs.readFileSync(path.join(root, "assets/len-lab.svg"), "utf8");
  assert.match(logo, /<title\b[^>]*>Лён Лаб<\/title>/i);
  assert.equal(fs.readFileSync(path.join(root, "assets/len-engineering.svg"), "utf8"), logo);
  for (const page of ["index.html", "review/r08/index.html", "review/r09/index.html"]) {
    const markup = fs.readFileSync(path.join(root, page), "utf8");
    const brands = [...markup.matchAll(/<a class="(?:library-brand|passport-home)"[^>]*>([\s\S]*?)<\/a>/g)];
    assert.ok(brands.length, page);
    for (const brand of brands) assert.match(brand[1], /src="(?:\.\.\/)*assets\/len-lab\.svg"/);
    if (page === "index.html") {
      const dialog = markup.slice(markup.indexOf('<dialog id="catalog-model"'), markup.indexOf('</dialog>'));
      assert.match(dialog, /src="assets\/len-lab\.svg"/);
    }
  }
});

test("R10 opens with equipment and shelf dimensions in the assembly view", () => {
  const html = fs.readFileSync(path.join(root, "review/r09/index.html"), "utf8");
  const model = html.slice(html.indexOf('data-rack-panel="model"'), html.indexOf('data-rack-panel="description"'));
  const toggle = model.match(/<input\b[^>]*\bid="printers"[^>]*>/)?.[0];
  assert.ok(toggle && /\bchecked\b/.test(toggle), "Show the printer installation by default");
  assert.match(model, /id="placement-groups"/);
  for (const size of ["2440 × 768 × 1331", "1219 × 768", "1200 × 726"]) {
    assert.ok(model.includes(size), `Missing dimension on the opening tab: ${size}`);
  }
});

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
