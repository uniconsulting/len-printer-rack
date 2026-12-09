const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const rack = require("../review/r09/r10-geometry.json");
const context = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../rack-sections.js"), "utf8"), context);
const { sections, clipTriangle } = context.window.RackSections;

const edgeLow = [6, 0, 1103], edgeHigh = [230, 231, 1347];
function part(id) {
  const mesh = rack.find(body => body.id === id);
  const coords = [0, 1, 2].map(axis => mesh.v.filter((_, index) => index % 3 === axis));
  const bounds = {lo: coords.map(values => Math.min(...values)), hi: coords.map(values => Math.max(...values))};
  return {mesh, bounds};
}

function inPlaneTriangles(face) {
  const axis = face.normal.findIndex(value => value !== 0);
  const u = (axis + 1) % 3, v = (axis + 2) % 3;
  const triangles = [];
  for (let i = 0; i < face.positions.length; i += 9) {
    triangles.push([i, i + 3, i + 6].map(k => [face.positions[k + u], face.positions[k + v]]));
  }
  return triangles;
}
const twiceArea = (a, b, c) => (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);

test("clipping a face at a corner keeps its winding and every point inside", () => {
  const triangle = [[-1, 0, 0], [3, 0, 0], [-1, 4, 0]];
  const polygon = clipTriangle(triangle, [0, 0, -1], [1, 1, 1]);
  let area = 0;
  for (let i = 1; i + 1 < polygon.length; i++) {
    area += twiceArea(polygon[0], polygon[i], polygon[i+1]) / 2;
  }
  assert.equal(area, 1);
  assert.ok(polygon.every(([x, y, z]) => x >= 0 && x <= 1 && y >= 0 && y <= 1 && z === 0));
  assert.equal(clipTriangle(triangle, [4, 4, 1], [5, 5, 2]).length, 0);
});

test("the two exposed MDF faces span the full 25 mm thickness", () => {
  const {mesh, bounds} = part("MDF9-003");
  const faces = sections(mesh, bounds, edgeLow, edgeHigh);
  assert.equal(faces.length, 2);
  for (const [axis, length] of [[0, 209], [1, 203]]) {
    const face = faces.find(f => f.normal[axis] === 1);
    const area = inPlaneTriangles(face).reduce((sum, triangle) => sum + twiceArea(...triangle)/2, 0);
    assert.ok(Math.abs(area - length * 25) < 1e-6);
  }
  // Coincidence with an original face must not add another surface there.
  assert.equal(sections(mesh, bounds, bounds.lo, bounds.hi).length, 0);
});

test("the upright has a solid wall around a hollow centre after sectioning", () => {
  const {mesh, bounds} = part("PST9-001");
  const face = sections(mesh, bounds, edgeLow, edgeHigh).find(f => f.normal[2] === -1);
  const triangles = inPlaneTriangles(face);
  assert.ok(triangles.length > 0 && triangles.every(t => twiceArea(...t) < 0));
  const covered = point => triangles.some(([a,b,c]) =>
    [[a,b], [b,c], [c,a]].every(([p,q]) => twiceArea(p,q,point) <= 1e-8));
  assert.equal(covered([21.5, 26]), true);
  assert.equal(covered([40, 26]), false);
});
