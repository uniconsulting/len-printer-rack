"use strict";

// Material coordinates and projected pixel footprints are in millimetres.
// The studio finishes are powder coat (5), oak over plywood (6), and oak over MDF (7).
const surfaceGLSL = `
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
  if (materialId < 0.5 || (materialId > 2.5 && materialId < 4.5)) return base;
  vec3 axis = abs(normalize(normal));
  bool face = axis.z >= max(axis.x, axis.y);
  vec2 uv = face ? pointMM.xy : vec2(axis.x > axis.y ? pointMM.y : pointMM.x, pointMM.z);
  vec2 skew = vec2(0.8 * uv.x + 0.6 * uv.y, -0.6 * uv.x + 0.8 * uv.y);
  if (materialId > 4.5 && materialId < 5.5) {
    // Fine-grain matte powder coat responds at useful scales without sparkling.
    float grain = rackDetail(uv, vec2(0.64), mmPerPixel);
    float peel = rackDetail(skew, vec2(2.6), mmPerPixel);
    return vec3(0.135, 0.147, 0.151) * (1.0 + grain * 0.16 + peel * 0.075);
  }
  bool oak = materialId > 5.5;
  bool plywood = oak ? materialId < 6.5 : materialId > 1.5;
  if (oak) {
    float coreThickness = plywood ? 18.0 : 25.0;
    if (face || pointMM.z > coreThickness - 0.8) {
      vec2 grain = face ? pointMM.xy : vec2(uv.x, pointMM.z);
      float figure = rackNoise(grain / vec2(215.0, 68.0));
      float warp = figure * 28.0 + rackNoise(grain / vec2(104.0, 42.0)) * 12.0;
      vec2 fibres = vec2(grain.x, grain.y + warp);
      float staves = rackDetail(fibres, vec2(192.0, 28.0), mmPerPixel);
      float flow = rackDetail(fibres, vec2(98.0, 10.0), mmPerPixel);
      float latewood = rackDetail(fibres, vec2(72.0, 3.2), mmPerPixel);
      float vessels = min(0.0, rackDetail(fibres, vec2(6.7, 0.9), mmPerPixel));
      float colour = figure * 0.05 + staves * 0.08 + flow * 0.11 + latewood * 0.13 + vessels * 0.08;
      return vec3(0.789, 0.710, 0.653) * (1.0 + colour);
    }
  }
  float broad = rackDetail(uv, vec2(13.0, 10.0), mmPerPixel);
  if (!plywood) {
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
`;

const studioGLSL = `
uniform sampler2D rackShadow;
uniform vec3 rackLight, rackLightRight, rackLightUp, rackShadowCenter, rackShadowExtent;
uniform float rackShadowTexel, rackShadowEnabled;

float rackReadDepth(vec2 uv) {
  return dot(texture2D(rackShadow, uv), vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0));
}

float rackVisibility(vec3 world, vec3 normal) {
  if (rackShadowEnabled < 0.5) return 1.0;
  vec3 q = world - rackShadowCenter;
  vec3 p = vec3(dot(q, rackLightRight), dot(q, rackLightUp), -dot(q, rackLight));
  p = p / rackShadowExtent * 0.5 + 0.5;
  if (p.x <= 0.0 || p.y <= 0.0 || p.x >= 1.0 || p.y >= 1.0 || p.z <= 0.0 || p.z >= 1.0) return 1.0;
  float range = rackShadowExtent.z * 2.0;
  float facing = max(0.0, dot(normal, rackLight));
  // Compare each tap against the receiver plane at that light-space position.
  // A single depth for the kernel would make sloped faces shadow themselves.
  vec2 slope = vec2(dot(normal, rackLightRight), dot(normal, rackLightUp));
  slope *= rackShadowExtent.xy / (max(.085, facing) * rackShadowExtent.z);
  float rounding = rackShadowTexel * 0.5 * (abs(slope.x) + abs(slope.y));
  float depth = p.z - rounding - (0.55 + 2.4 * (1.0 - facing)) / range;
  float probe = rackShadowTexel * 4.0;
  float blocker = rackReadDepth(p.xy);
  blocker = min(blocker, rackReadDepth(p.xy + vec2(probe, 0.0)) - probe * slope.x);
  blocker = min(blocker, rackReadDepth(p.xy - vec2(probe, 0.0)) + probe * slope.x);
  blocker = min(blocker, rackReadDepth(p.xy + vec2(0.0, probe)) - probe * slope.y);
  blocker = min(blocker, rackReadDepth(p.xy - vec2(0.0, probe)) + probe * slope.y);
  float separation = max(0.0, depth - blocker) * range;
  float radius = rackShadowTexel * (0.95 + min(4.0, separation * 0.0105));
  float visible = 0.0;
  for (int x = -2; x <= 2; x++) {
    for (int y = -2; y <= 2; y++) {
      vec2 delta = vec2(float(x), float(y)) * radius;
      float weight = (3.0 - abs(float(x))) * (3.0 - abs(float(y)));
      visible += weight * step(depth + dot(delta, slope), rackReadDepth(p.xy + delta));
    }
  }
  return visible / 81.0;
}

vec3 rackStudioLight(vec3 base, vec3 n, vec3 eye, vec3 world, bool powder) {
  vec3 linear = pow(max(base, vec3(0.0)), vec3(2.2));
  vec3 fill = normalize(vec3(0.82, -0.05, 0.48));
  float sky = .33 + .33 * (n.z * .5 + .5);
  float key = max(dot(n, rackLight), 0.0);
  float bounce = .28 * max(dot(n, fill), 0.0) + .09 * max(-n.y, 0.0);
  float visible = key > .025 ? rackVisibility(world, n) : 1.0;
  float satin = pow(max(dot(n, normalize(rackLight + eye)), 0.0), powder ? 13.0 : 21.0);
  float rim = pow(1.0 - abs(dot(n, eye)), 3.0) * max(dot(n, fill), 0.0);
  linear *= vec3(sky + bounce) + vec3(1.0, .94, .84) * (.64 * key * visible);
  linear += vec3(.005 * rim + (powder ? .012 : .005) * satin * visible * key);
  return pow(clamp(linear, 0.0, 1.0), vec3(1.0 / 2.2));
}

vec4 rackGroundShadow(vec3 world, float strength) {
  float opacity = (1.0 - rackVisibility(world, vec3(0.0, 0.0, 1.0))) * strength;
  return vec4(.19, .20, .19, opacity);
}
`;

const light = normalize([-0.39, -0.35, 0.93]);
const lightRight = normalize([-light[1], light[0], 0]);
const lightUp = [
  -light[2] * lightRight[1],
  light[2] * lightRight[0],
  light[0] * lightRight[1] - light[1] * lightRight[0],
];

function normalize(v) {
  const length = Math.hypot(...v);
  return v.map(x => x / length);
}

function shadowUniforms(gl, program) {
  return Object.fromEntries([
    "rackShadow", "rackLight", "rackLightRight", "rackLightUp", "rackShadowCenter",
    "rackShadowExtent", "rackShadowTexel", "rackShadowEnabled",
  ].map(name => [name, gl.getUniformLocation(program, name)]));
}

function makeShadowProgram(gl) {
  const program = gl.createProgram();
  const vertex = `
    attribute vec3 position;
    uniform vec3 shift, center, right, up, eye, extent;
    uniform float unit;
    void main() {
      vec3 q = position * unit + shift - center;
      gl_Position = vec4(vec3(dot(q, right), dot(q, up), -dot(q, eye)) / extent, 1.0);
    }`;
  const fragment = `
    precision highp float;
    void main() {
      vec4 pack = fract(min(gl_FragCoord.z, .9999998) * vec4(1.0, 255.0, 65025.0, 16581375.0));
      gl_FragColor = pack - pack.yzww * vec4(1.0/255.0, 1.0/255.0, 1.0/255.0, 0.0);
    }`;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  return program;
}

function createShadowStage(gl, unit) {
  const size = Math.min(1536, gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
  const texture = gl.createTexture(), buffer = gl.createFramebuffer(), depth = gl.createRenderbuffer();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, size, size);
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindRenderbuffer(gl.RENDERBUFFER, null);
  const program = complete ? makeShadowProgram(gl) : null;
  const position = complete ? gl.getAttribLocation(program, "position") : -1;
  const attributeCount = gl.getParameter(gl.MAX_VERTEX_ATTRIBS);
  const u = complete ? Object.fromEntries(
    ["shift", "center", "right", "up", "eye", "extent", "unit"].map(name => [name, gl.getUniformLocation(program, name)]),
  ) : null;
  let cachedKey, center, extent;
  const project = (extent, v) => extent.reduce((sum, h, i) => sum + h * Math.abs(v[i]), 0);

  function render(key, lo, hi, draw) {
    if (!complete || key === cachedKey) return complete;
    const half = hi.map((x, i) => (x - lo[i]) / 2);
    center = hi.map((x, i) => x - half[i]);
    extent = [project(half, lightRight) + 32, project(half, lightUp) + 32, Math.hypot(...half) * 1.65 + 500];
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.viewport(0, 0, size, size);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.DITHER);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform3fv(u.center, center);
    gl.uniform3fv(u.right, lightRight);
    gl.uniform3fv(u.up, lightUp);
    gl.uniform3fv(u.eye, light);
    gl.uniform3fv(u.extent, extent);
    gl.uniform1f(u.unit, unit);
    // Attribute enable flags belong to the context in WebGL 1. The depth
    // program reads only positions, so no colour or normal buffers are needed.
    const disabled = [];
    for (let i = 0; i < attributeCount; i++) {
      if (i !== position && gl.getVertexAttrib(i, gl.VERTEX_ATTRIB_ARRAY_ENABLED)) {
        gl.disableVertexAttribArray(i);
        disabled.push(i);
      }
    }
    try {
      draw(position, shift => gl.uniform3fv(u.shift, shift));
    } finally {
      disabled.forEach(i => gl.enableVertexAttribArray(i));
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.enable(gl.DITHER);
    }
    cachedKey = key;
    return true;
  }

  function bind(uniforms, enabled) {
    gl.uniform3fv(uniforms.rackLight, light);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(uniforms.rackShadow, 0);
    gl.uniform1f(uniforms.rackShadowEnabled, enabled && complete ? 1 : 0);
    if (!enabled || !complete) return;
    gl.uniform1f(uniforms.rackShadowTexel, 1 / size);
    gl.uniform3fv(uniforms.rackLightRight, lightRight);
    gl.uniform3fv(uniforms.rackLightUp, lightUp);
    gl.uniform3fv(uniforms.rackShadowCenter, center);
    gl.uniform3fv(uniforms.rackShadowExtent, extent);
  }

  return { render, bind };
}

function groundCorners(lo, hi) {
  const x = lo[0] - 1400, y = lo[1] - 1400, u = hi[0] + 1400, v = hi[1] + 1400;
  const z = lo[2] - 0.55;
  return [[x, y, z], [u, y, z], [u, v, z], [x, y, z], [u, v, z], [x, v, z]];
}

window.RackMaterial = Object.freeze({ surfaceGLSL, studioGLSL, createShadowStage, shadowUniforms, groundCorners });
