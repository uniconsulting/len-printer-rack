"use strict";

(() => {
  const epsilon = 1e-7;
  const mix = (a, b, t) => a + (b - a) * t;

  function clipPolygon(poly, axis, plane, side) {
    const clipped = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const da = a[axis] - plane, db = b[axis] - plane;
      if (side * da >= 0) clipped.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        // Match the section generator's interpolation direction on shared edges.
        const [low, high] = da < 0 ? [a, b] : [b, a];
        const t = (plane - low[axis]) / (high[axis] - low[axis]);
        clipped.push(low.map((value, j) => j === axis ? plane : mix(value, high[j], t)));
      }
    }
    return clipped;
  }

  // Clip against the six faces of a millimetre AABB, preserving vertex winding.
  function clipTriangle(triangle, lo, hi) {
    let poly = triangle;
    for (let axis = 0; axis < 3 && poly.length >= 3; axis++) {
      poly = clipPolygon(clipPolygon(poly, axis, lo[axis], 1), axis, hi[axis], -1);
    }
    return poly.length < 3 ? [] : poly;
  }

  function sliceEdges(mesh, axis, plane) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    const edges = [];
    for (let i = 0; i < mesh.f.length; i += 3) {
      const points = [];
      for (let j = 0; j < 3; j++) {
        let a = mesh.f[i + j] * 3, b = mesh.f[i + ((j + 1) % 3)] * 3;
        if (mesh.v[a + axis] > mesh.v[b + axis]) [a, b] = [b, a];
        const low = mesh.v[a + axis], high = mesh.v[b + axis];
        // A vertex on the plane belongs to the positive half-space. The same
        // shared edge is interpolated in the same direction in both triangles.
        if (low >= plane || high < plane) continue;
        const t = (plane - low) / (high - low);
        points.push([mix(mesh.v[a + u], mesh.v[b + u], t), mix(mesh.v[a + v], mesh.v[b + v], t)]);
      }
      if (points.length !== 2 || Math.abs(points[1][0] - points[0][0]) < epsilon) continue;
      if (points[0][0] > points[1][0]) points.reverse();
      edges.push(points);
    }
    return edges;
  }

  function clipHeight(poly, limit, side) {
    const clipped = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const aIn = side * (a[1] - limit) >= 0, bIn = side * (b[1] - limit) >= 0;
      if (aIn) clipped.push(a);
      if (aIn !== bIn) clipped.push([mix(a[0], b[0], (limit - a[1]) / (b[1] - a[1])), limit]);
    }
    return clipped;
  }

  function cap(mesh, axis, plane, side, lo, hi) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    const edges = sliceEdges(mesh, axis, plane);
    const stops = [lo[u], hi[u]];
    for (const edge of edges) for (const [x] of edge) if (x > lo[u] && x < hi[u]) stops.push(x);
    stops.sort((a, b) => a - b);
    const at = ([[x0, y0], [x1, y1]], x) => mix(y0, y1, (x - x0) / (x1 - x0));
    const positions = [];
    for (let i = 1; i < stops.length; i++) {
      const left = stops[i - 1], right = stops[i];
      if (right - left < epsilon) continue;
      const mid = (left + right) / 2;
      const crossings = edges.filter(([a, b]) => a[0] < mid && mid < b[0]);
      crossings.sort((a, b) => at(a, mid) - at(b, mid));
      if (crossings.length % 2) throw Error(`Открытый контур сечения ${mesh.id}`);
      // Alternating crossings fill only the solid spans, including sections with holes.
      for (let j = 0; j < crossings.length; j += 2) {
        const low = crossings[j], high = crossings[j + 1];
        if (at(high, mid) - at(low, mid) < epsilon) continue;
        const quad = [[left, at(low, left)], [right, at(low, right)],
                      [right, at(high, right)], [left, at(high, left)]];
        const poly = clipHeight(clipHeight(quad, lo[v], 1), hi[v], -1);
        for (let k = 1; k < poly.length - 1; k++) {
          const a = poly[0], b = poly[k], c = poly[k + 1];
          const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
          if (area <= epsilon) continue;
          for (const point of side > 0 ? [a, b, c] : [a, c, b]) {
            const xyz = [];
            xyz[axis] = plane; xyz[u] = point[0]; xyz[v] = point[1];
            positions.push(...xyz);
          }
        }
      }
    }
    return positions;
  }

  function sections(mesh, bounds, lo, hi) {
    if (bounds.lo.some((min, i) => min > hi[i] || bounds.hi[i] < lo[i])) return [];
    const result = [];
    for (let axis = 0; axis < 3; axis++) {
      for (const [plane, side] of [[lo[axis], -1], [hi[axis], 1]]) {
        if (plane <= bounds.lo[axis] + epsilon || plane >= bounds.hi[axis] - epsilon) continue;
        const positions = cap(mesh, axis, plane, side, lo, hi);
        if (positions.length) {
          const normal = [0, 0, 0];
          normal[axis] = side;
          result.push({positions, normal});
        }
      }
    }
    return result;
  }

  window.RackSections = Object.freeze({sections, clipTriangle});
})();
