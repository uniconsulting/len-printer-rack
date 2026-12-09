const vertexShader = `
  attribute vec3 position;
  attribute vec3 normal;
  uniform vec4 turn;
  uniform mat4 projection;
  varying vec3 surfaceNormal;

  vec3 rotate(vec3 point) {
    vec3 yaw = vec3(turn.x * point.x + turn.y * point.z,
      point.y, -turn.y * point.x + turn.x * point.z);
    return vec3(yaw.x, turn.z * yaw.y - turn.w * yaw.z,
      turn.w * yaw.y + turn.z * yaw.z);
  }

  void main() {
    surfaceNormal = rotate(normal);
    gl_Position = projection * vec4(rotate(position) - vec3(0.0, 0.0, 2.7), 1.0);
    gl_Position.y += 0.14 * gl_Position.w;
  }
`;

const fragmentShader = `
  precision mediump float;
  uniform vec3 material;
  varying vec3 surfaceNormal;

  void main() {
    vec3 n = normalize(surfaceNormal);
    float key = max(0.0, dot(n, normalize(vec3(-0.45, 0.85, 0.55))));
    float fill = max(0.0, dot(n, normalize(vec3(0.75, -0.15, 0.4))));
    vec3 linearColor = min(vec3(1.0), material * (0.28 + 0.72 * key + 0.21 * fill));
    gl_FragColor = vec4(pow(linearColor, vec3(1.0 / 2.2)), 1.0);
  }
`;

function makeProgram(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexShader], [gl.FRAGMENT_SHADER, fragmentShader]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const error = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      gl.deleteProgram(program);
      throw new Error(error);
    }
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const error = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(error);
  }
  return program;
}

// The preview GLBs have one mesh with indexed, quantized surfaces and two known materials.
function previewSurfaces(data) {
  const header = new DataView(data);
  if (header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2 ||
      header.getUint32(8, true) !== data.byteLength || header.getUint32(16, true) !== 0x4e4f534a) {
    throw new Error("Invalid preview GLB header");
  }
  const jsonLength = header.getUint32(12, true);
  const binaryHeader = 20 + jsonLength;
  const binaryStart = binaryHeader + 8;
  if (header.getUint32(binaryHeader + 4, true) !== 0x004e4942 ||
      header.getUint32(binaryHeader, true) + binaryStart !== data.byteLength) {
    throw new Error("Invalid preview GLB buffer");
  }
  const model = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, jsonLength)));
  const bufferBytes = (view) => new Uint8Array(data, binaryStart + view.byteOffset, view.byteLength);

  return model.meshes[0].primitives.map((primitive) => {
    const position = model.accessors[primitive.attributes.POSITION];
    const normal = model.accessors[primitive.attributes.NORMAL];
    const indices = model.accessors[primitive.indices];
    const vertices = model.bufferViews[position.bufferView];
    if (normal.bufferView !== position.bufferView || position.componentType !== 5122 ||
        normal.componentType !== 5120 || indices.componentType !== 5123) {
      throw new Error("Unexpected preview vertex layout");
    }
    const color = model.materials[primitive.material].pbrMetallicRoughness.baseColorFactor;
    return {
      vertices: bufferBytes(vertices), stride: vertices.byteStride,
      positionOffset: position.byteOffset, normalOffset: normal.byteOffset,
      indices: bufferBytes(model.bufferViews[indices.bufferView]), count: indices.count,
      color: color.slice(0, 3),
    };
  });
}

const initialYaw = -0.29;
const initialPitch = 0.56;
const fullTurn = Math.PI * 2;
const minZoom = 0.64;
const maxZoom = 2.55;

export function createModelViewer(canvas, onContextLost, { wheelRequiresFocus = false } = {}) {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true });
  if (!gl) return null;

  const program = makeProgram(gl);
  const position = gl.getAttribLocation(program, "position");
  const normal = gl.getAttribLocation(program, "normal");
  const turn = gl.getUniformLocation(program, "turn");
  const projection = gl.getUniformLocation(program, "projection");
  const material = gl.getUniformLocation(program, "material");
  const meshCache = new Map();
  const pointers = new Map();
  const events = new AbortController();
  let mesh;
  let visible = false;
  let frame = 0;
  let yaw = initialYaw;
  let pitch = initialPitch;
  let zoom = 1;

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.clearColor(0, 0, 0, 0);

  function draw() {
    frame = 0;
    if (!visible || !mesh || !canvas.clientWidth || !canvas.clientHeight) return;
    const density = Math.min(window.devicePixelRatio || 1, 1.75, 1440 / Math.max(canvas.clientWidth, canvas.clientHeight));
    const width = Math.max(1, Math.round(canvas.clientWidth * density));
    const height = Math.max(1, Math.round(canvas.clientHeight * density));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);
    gl.uniform4f(turn, Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch));
    const aspect = width / height;
    const focal = zoom * Math.min(1, aspect) / Math.tan(Math.PI / 10);
    const near = 0.1;
    const far = 9;
    gl.uniformMatrix4fv(projection, false, [
      focal / aspect, 0, 0, 0,
      0, focal, 0, 0,
      0, 0, (far + near) / (near - far), -1,
      0, 0, (2 * far * near) / (near - far), 0,
    ]);

    gl.enableVertexAttribArray(position);
    gl.enableVertexAttribArray(normal);
    for (const surface of mesh) {
      gl.bindBuffer(gl.ARRAY_BUFFER, surface.vertices);
      gl.vertexAttribPointer(position, 3, gl.SHORT, true, surface.stride, surface.positionOffset);
      gl.vertexAttribPointer(normal, 3, gl.BYTE, true, surface.stride, surface.normalOffset);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, surface.indices);
      gl.uniform3fv(material, surface.color);
      gl.drawElements(gl.TRIANGLES, surface.count, gl.UNSIGNED_SHORT, 0);
    }
  }

  function redraw() {
    if (visible && !frame) frame = requestAnimationFrame(draw);
  }

  function upload(target, content) {
    const buffer = gl.createBuffer();
    if (!buffer) throw new Error("Could not allocate a model buffer");
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, content, gl.STATIC_DRAW);
    return buffer;
  }

  async function setMesh(url, signal) {
    if (!meshCache.has(url)) {
      const response = await fetch(url, { signal });
      if (!response.ok) throw new Error(`Could not load preview GLB (${response.status})`);
      const decoded = previewSurfaces(await response.arrayBuffer());
      if (signal.aborted) return;
      meshCache.set(url, decoded.map((surface) => ({
        ...surface,
        vertices: upload(gl.ARRAY_BUFFER, surface.vertices),
        indices: upload(gl.ELEMENT_ARRAY_BUFFER, surface.indices),
      })));
    }
    if (signal.aborted) return;
    mesh = meshCache.get(url);
    redraw();
  }

  function orbit(x, y) {
    yaw = (yaw + x) % fullTurn;
    pitch = Math.max(-1.54, Math.min(1.54, pitch + y));
    redraw();
  }

  function changeZoom(factor) {
    zoom = Math.max(minZoom, Math.min(maxZoom, zoom * factor));
    redraw();
  }

  function camera(action) {
    if (action === "reset") {
      yaw = initialYaw;
      pitch = initialPitch;
      zoom = 1;
      redraw();
    } else {
      changeZoom(action === "in" ? 1.22 : 1 / 1.22);
    }
  }

  function pinchDistance() {
    if (pointers.size !== 2) return 0;
    const [first, second] = pointers.values();
    return Math.hypot(first[0] - second[0], first[1] - second[1]);
  }

  const listener = { signal: events.signal };
  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || pointers.size === 2) return;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, [event.clientX, event.clientY]);
  }, listener);
  canvas.addEventListener("pointermove", (event) => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const distance = pinchDistance();
    pointers.set(event.pointerId, [event.clientX, event.clientY]);
    if (pointers.size === 1) orbit((event.clientX - previous[0]) * 0.014, (event.clientY - previous[1]) * 0.014);
    else if (distance > 1) changeZoom(pinchDistance() / distance);
  }, listener);
  for (const kind of ["pointerup", "pointercancel", "lostpointercapture"]) {
    canvas.addEventListener(kind, (event) => pointers.delete(event.pointerId), listener);
  }
  canvas.addEventListener("wheel", (event) => {
    if (event.ctrlKey || event.metaKey || (wheelRequiresFocus && document.activeElement !== canvas)) return;
    event.preventDefault();
    const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1);
    changeZoom(Math.exp(-pixels * 0.0015));
  }, { ...listener, passive: false });
  canvas.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key;
    const directions = { ArrowLeft: [-0.16, 0], ArrowRight: [0.16, 0], ArrowUp: [0, -0.16], ArrowDown: [0, 0.16] };
    const actions = { "+": "in", "=": "in", "-": "out", Home: "reset" };
    if (Object.hasOwn(directions, key)) orbit(...directions[key]);
    else if (Object.hasOwn(actions, key)) camera(actions[key]);
    else return;
    event.preventDefault();
  }, listener);
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    onContextLost();
  }, listener);

  const resizeObserver = new ResizeObserver(redraw);
  resizeObserver.observe(canvas);

  function setVisible(next) {
    visible = next;
    if (next) redraw();
    else {
      cancelAnimationFrame(frame);
      frame = 0;
      pointers.clear();
    }
  }

  function dispose() {
    setVisible(false);
    resizeObserver.disconnect();
    events.abort();
    for (const surfaces of meshCache.values()) {
      for (const surface of surfaces) {
        gl.deleteBuffer(surface.vertices);
        gl.deleteBuffer(surface.indices);
      }
    }
    meshCache.clear();
    gl.deleteProgram(program);
  }

  return { setMesh, setVisible, camera, dispose };
}
