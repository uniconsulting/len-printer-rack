"use strict";

// Coordinates and the pixel footprint are in millimetres. Keep the pattern on
// the board when the camera or an exploded assembly moves. IDs match the BOM.
window.RackMaterial = Object.freeze({
  surfaceGLSL: `
float rackHash(vec2 lattice) {
  vec3 p = fract(vec3(lattice.xyx) * vec3(0.1031, 0.11369, 0.13787));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float rackNoise(vec2 point) {
  vec2 cell = floor(point);
  vec2 t = fract(point);
  t = t * t * (3.0 - 2.0 * t);
  float low = mix(rackHash(cell), rackHash(cell + vec2(1.0, 0.0)), t.x);
  float high = mix(rackHash(cell + vec2(0.0, 1.0)), rackHash(cell + vec2(1.0)), t.x);
  return mix(low, high, t.y) - 0.5;
}

float rackDetail(vec2 uv, vec2 spacing, float footprint) {
  float cell = min(spacing.x, spacing.y);
  float visibility = 1.0 - smoothstep(cell * 0.32, cell * 1.25, footprint);
  return rackNoise(uv / spacing) * visibility;
}

vec3 rackSurface(vec3 base, vec3 pointMM, vec3 normal, float materialId, float mmPerPixel) {
  if (materialId < 0.5 || materialId > 2.5) return base;
  vec3 axis = abs(normalize(normal));
  bool face = axis.z >= max(axis.x, axis.y);
  vec2 uv = face ? pointMM.xy : vec2(axis.x > axis.y ? pointMM.y : pointMM.x, pointMM.z);
  vec2 skew = vec2(0.8 * uv.x + 0.6 * uv.y, -0.6 * uv.x + 0.8 * uv.y);
  float broad = rackDetail(uv, vec2(13.0, 10.0), mmPerPixel);
  if (materialId < 1.5) {
    // Fine, randomly oriented pressed fibres. MDF has no veneer stripes.
    float fibres = rackDetail(skew, vec2(3.2, 0.85), mmPerPixel)
                 + rackDetail(uv, vec2(0.7, 2.6), mmPerPixel) * 0.55;
    float flecks = rackDetail(uv, vec2(0.65), mmPerPixel);
    if (face) {
      return base * vec3(1.05, 1.03, 0.98) *
             (1.0 + broad * 0.032 + fibres * 0.085 + flecks * 0.055);
    }
    // Broader fibre bundles remain legible at normal viewing distance; their
    // uneven lengths avoid the parallel glue lines of a plywood cross-section.
    float bundles = rackDetail(vec2(uv.x, uv.y + broad * 2.0), vec2(5.5, 2.8), mmPerPixel);
    float mottling = rackDetail(skew, vec2(3.9, 3.2), mmPerPixel);
    vec3 core = mix(base, vec3(0.73, 0.52, 0.33), 0.65);
    return core * (1.0 + broad * 0.065 + bundles * 0.18 + mottling * 0.095
                        + fibres * 0.31 + flecks * 0.18);
  }
  // Birch plywood has a veneer face and alternating plies on the exposed edge.
  if (face) {
    float figure = rackDetail(vec2(uv.x, uv.y + broad * 6.0), vec2(70.0, 6.0), mmPerPixel);
    return base * (1.0 + 0.045 * broad + 0.18 * figure);
  }
  float bands = cos(uv.y * 2.0944) * (1.0 - smoothstep(0.48, 1.5, mmPerPixel));
  float veneer = rackDetail(uv, vec2(4.0, 0.9), mmPerPixel);
  return base * vec3(0.93, 0.85, 0.75) * (1.0 + bands * 0.12 + veneer * 0.17);
}
`,
});
