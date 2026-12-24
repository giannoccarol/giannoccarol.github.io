// The phone in the header of each phone page, and in the big tile of the home page mosaic, as a 3D model. It appears
// over its photo, comes round and starts up: the boot animation of its LineageOS, then its own screen. In the header it
// also follows a drag. Hand-written WebGL, no library. Every phone has a model of its own, packed by
// tools/phone-model.py: sizes, shapes, colours and materials are in the file. Its photo in the page is a picture of the
// model (tools/phone-still.html), and without WebGL it simply stays where it is.
(function () {
  // tone: exposure, contrast and contrast pivot of the final colour. The black phones are a little darker and more
  // contrasted: deep black, brighter logo and camera ring.
  // boot and screen: what the screen shows, made by tools/phone-screens.py from the LineageOS sources and from
  // screenshots. The two Lumias with Android 11 end on the first screen of a new installation: the upper part of it is
  // blank, and the big tile of the home page shows only that, so there the logo stays
  const PHONES = {
    "lumia-950-xl": { model: "lumia-950-xl.bin?v=697404edd2", tone: [0.85, 1.3, 0.3], boot: "boot-24.webp?v=8587271c44", screen: "screen-lumia-950-xl.webp?v=6b56e68253" },
    "lumia-950": { model: "lumia-950.bin?v=63a960e88e", tone: [0.85, 1.3, 0.3], boot: "boot-24.webp?v=8587271c44", screen: "screen-lumia-950.webp?v=d784c9615a" },
    "lumia-1520": { model: "lumia-1520.bin?v=cf2878219c", tone: [1, 1, 0.5], boot: "boot-18.webp?v=eeab9a48f5", screen: "screen-first-start.webp?v=58d6606830", logoStays: true },
    "lumia-930": { model: "lumia-930.bin?v=be33ca37dd", tone: [1, 1, 0.5], boot: "boot-18.webp?v=eeab9a48f5", screen: "screen-first-start.webp?v=58d6606830", logoStays: true },
    "blackberry-classic": { model: "blackberry-classic.bin?v=62d0811cd4", tone: [0.85, 1.3, 0.3], boot: "boot-18.webp?v=eeab9a48f5", screen: "screen-blackberry-classic.webp?v=416e4a21e8" }
  };
  // the frames of a boot animation, one after the other in one picture. wide: how much of the screen's width they take
  const BOOT = {
    "boot-24.webp?v=8587271c44": { columns: 12, rows: 8, count: 96, wide: 0.2815, shape: 0.7149 },
    "boot-18.webp?v=eeab9a48f5": { columns: 12, rows: 10, count: 111, wide: 0.3877, shape: 0.5605 }
  };
  const FPS = 30, STILL = 0.8, FADE = 0.35; // frames a second; then the finished logo stays, and gives way to the screen

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- small matrix helpers (column-major, as WebGL wants) ----------
  function perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
  }
  function multiply(a, b) {
    const o = new Array(16);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++)
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  }
  function rotateY(t) { const c = Math.cos(t), s = Math.sin(t); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; }
  function rotateX(t) { const c = Math.cos(t), s = Math.sin(t); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; }
  function translate(x, y, z) { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]; }
  function ease(x) { x = Math.max(0, Math.min(1, x)); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(2 - 2 * x, 3) / 2; }

  // ---------- shaders ----------
  // Each part of the model has its colour, and says how metallic and how rough it is.
  const VS = [
    "attribute vec3 aPos; attribute vec3 aNor; attribute float aMat;",
    "uniform mat4 uModel; uniform mat4 uViewProj; uniform float uUnit; uniform float uSize;",
    "uniform vec3 uColor[MATERIALS]; uniform vec3 uSurface[MATERIALS];", // metal, roughness, kind
    "varying vec3 vPos; varying vec3 vNor; varying vec3 vAt; varying vec3 vAcross; varying vec3 vUp; varying vec3 vColor; varying vec3 vSurface;",
    "void main() {",
    "  vAt = aPos * uUnit;", // millimetres
    "  vec4 wp = uModel * vec4(vAt * uSize, 1.0);",
    "  vPos = wp.xyz; vNor = (uModel * vec4(aNor, 0.0)).xyz;",
    "  vAcross = uModel[0].xyz; vUp = uModel[1].xyz;", // where the width and the height of the phone point
    "  int m = int(aMat + 0.5);",
    "  vColor = uColor[m]; vSurface = uSurface[m];",
    "  gl_Position = uViewProj * wp;",
    "}"
  ].join("\n");
  const FS = [
    "#ifdef GL_FRAGMENT_PRECISION_HIGH",
    "precision highp float;",
    "#else",
    "precision mediump float;",
    "#endif",
    "varying vec3 vPos; varying vec3 vNor; varying vec3 vAt; varying vec3 vAcross; varying vec3 vUp; varying vec3 vColor; varying vec3 vSurface;",
    "uniform vec3 uEye; uniform vec3 uAccent; uniform vec3 uTone; uniform vec4 uScreen; uniform vec4 uLens; uniform vec2 uLathe; uniform float uPixel;",
    // the lit screen: the frames of the boot animation, the picture that follows, which frame it is, how much of the
    // screen it takes and how high it is, and (uLit) the light of the screen, how far the picture has come, how much the
    // glass still mirrors
    "uniform sampler2D uBoot; uniform sampler2D uPicture; uniform vec4 uFrame; uniform vec3 uLogo; uniform vec3 uLit;",
    // a studio around the phone: dark floor, a soft box above, two tall strips at the sides. soft: a rough surface sees
    // it blurred
    "vec3 studio(vec3 r, float soft) {",
    "  float up = r.y * 0.5 + 0.5;",
    "  vec3 c = mix(vec3(0.015), vec3(0.12), smoothstep(0.25 - 0.25 * soft, 1.0, up));",
    "  c += vec3(0.9) * smoothstep(0.78 - 0.4 * soft, 0.97 + 0.3 * soft, up);",
    "  c += vec3(0.55) * smoothstep(0.6 - 0.5 * soft, 0.92 + 0.3 * soft, abs(r.x)) * smoothstep(0.35 - 0.3 * soft, 0.65 + 0.3 * soft, up);",
    "  return c;",
    "}",
    "void main() {",
    "  vec3 N = normalize(vNor);",
    "  vec3 V = normalize(uEye - vPos);",
    "  float metal = vSurface.x, rough = vSurface.y, kind = vSurface.z;",
    "  float rubber = step(4.5, kind), pane = step(3.5, kind) - rubber, lathe = step(2.5, kind) - pane - rubber;",
    "  float glass = step(0.5, kind) - lathe - rubber, polish = 1.0 - rough;",
    "  vec3 base = pow(vColor, vec3(2.2)), lit = vec3(0.0);",
    "  if (kind > 1.5 && kind < 2.5) {", // the screen: when it is off, dark glass, a little darker towards the bottom
    "    vec2 q = (vAt.xy - uScreen.xy) / uScreen.zw;",
    "    float down = 0.5 - q.y * 0.5;",
    "    base = pow(mix(vec3(0.040, 0.043, 0.063), vec3(0.012, 0.012, 0.016), down), vec3(2.2));",
    "    float d = (q.x + 1.0) * 0.36 + down * 0.42;", // a soft diagonal sheen, so the screen never reads as a flat black block
    "    base += 0.010 * smoothstep(0.12, 0.62, d) * (1.0 - smoothstep(0.62, 0.74, d));",
    "    vec2 b = (q - vec2(0.0, uLogo.z)) / uLogo.xy;",
    "    if (max(abs(b.x), abs(b.y)) < 0.99) lit = texture2D(uBoot, uFrame.xy + (vec2(b.x, -b.y) * 0.5 + 0.5) * uFrame.zw).rgb;",
    "    lit = mix(lit, texture2D(uPicture, vec2(q.x, -q.y) * 0.5 + 0.5).rgb, uLit.y) * uLit.x;",
    "  }",
    "  if (pane > 0.5) {", // the flat glass over the camera mirrors a light panel, which slides as the phone turns
    "    vec2 q = (vAt.xy - uLens.xy) / uLens.zw;",
    "    float lit = smoothstep(-0.03, 0.03, q.x + 0.15 * q.y + 0.3 - 2.2 * N.x);",
    "    base += mix(0.012, 0.05, q.y * 0.5 + 0.5) * lit;",
    "  }",
    "  if (rubber > 0.5) {", // rows of little dimples, a bit wider apart on the curved edges; too far away they blend
    "    vec2 q = max(abs(vAt.xy) - vec2(30.0, 59.35), 0.0);",
    "    q = (vAt.xy + sign(vAt.xy) * q * q * 0.041) / 1.3675;",
    "    vec2 a = q - floor(q + 0.5), b = q - 0.5 - floor(q);",
    "    if (dot(b, b) < dot(a, a)) a = b;",
    "    float r = length(a), dimple = exp(-pow(r / 0.216, 3.0));",
    "    float near = 1.0 - smoothstep(0.2, 0.42, uPixel / 1.3675 / max(dot(N, V), 0.05));",
    "    base *= mix(0.75, pow(1.0 - 0.7 * dimple, 2.2), near);",
    "    a *= 25.1 * r * dimple * near;",
    "    N = normalize(N - normalize(vAcross) * a.x - normalize(vUp) * a.y);",
    "  }",
    "  float spec = mix(mix(polish * polish * polish * 0.5 + 0.02, 0.9, metal), 0.9, glass);",
    "  float shine = mix(mix(mix(8.0, 70.0, polish * polish), 45.0, metal), 180.0, glass);",
    "  float refl = mix(mix(polish * polish, 0.95, metal), 1.0, glass);",
    "  spec *= 1.0 - 0.87 * pane; refl *= 1.0 - 0.5 * pane;", // that panel is its light: no flash over the whole disc
    "  vec3 L1 = normalize(vec3(-0.55, 0.75, 0.9));",
    "  vec3 L2 = normalize(vec3(0.9, 0.15, 0.45));",
    "  vec3 L3 = normalize(vec3(0.35, 0.3, -1.0));",
    "  float d1 = max(dot(N, L1), 0.0), d2 = max(dot(N, L2), 0.0), d3 = max(dot(N, L3), 0.0);",
    "  float ndv = max(dot(N, V), 0.0);",
    "  float seen = smoothstep(0.0, 0.16, ndv);", // no light on what is turning away: it would sparkle along thin edges
    "  float s = pow(max(dot(N, normalize(L1 + V)), 0.0), shine) + 0.5 * pow(max(dot(N, normalize(L2 + V)), 0.0), shine);",
    "  s *= seen;",
    "  float fres = 0.04 + 0.96 * pow(1.0 - ndv, 5.0) * seen;",
    "  vec3 env = studio(reflect(-V, N), rough);",
    "  float d4 = max(dot(N, normalize(vec3(0.25, -0.9, 0.35))), 0.0);", // a little light from below, for the edge with the USB port
    "  vec3 diffuse = base * (0.16 + 0.8 * d1 + 0.32 * d2 + 0.22 * d3 + 0.45 * d4);",
    "  vec3 tint = mix(vec3(1.0), base, metal);",
    "  float mirror = mix(mix(fres, 0.8, metal), (0.12 + 0.88 * fres) * uLit.z, glass);",
    "  vec3 col = diffuse * (1.0 - 0.45 * metal) + tint * s * spec + env * tint * refl * mirror;",
    "  if (lathe > 0.5) {", // fine circular grooves: each point reflects a fan of the studio, away from the middle
    "    vec3 out1 = normalize(vAcross * (vAt.x - uLathe.x) + vUp * (vAt.y - uLathe.y));", // away from the middle of the ring
    "    vec3 fan = vec3(0.0);",
    "    for (int i = 0; i < 13; i++) {",
    "      float t = (float(i) - 6.0) / 6.0;",
    "      vec3 n = normalize(N + out1 * t * 0.55);",
    "      fan += (studio(reflect(-V, n), 0.05) + 2.2 * pow(max(dot(n, L3), 0.0), 70.0) + 1.6 * pow(max(dot(n, L1), 0.0), 70.0)) * (1.0 - 0.5 * t * t);",
    "    }",
    "    col = base * (0.1 + 0.9 * (1.0 - exp(-0.13 * fan)));",
    "  }",
    "  col += uAccent * pow(1.0 - ndv, 3.0) * d3 * seen * 0.1;",
    "  vec3 c = pow(col * uTone.x, vec3(1.0 / 2.2));",
    "  c = clamp((c - uTone.z) * uTone.y + uTone.z, 0.0, 1.0);",
    "  c = 1.0 - (1.0 - c) * (1.0 - lit);", // the glass still shines a little over what the screen shows
    "  gl_FragColor = vec4(c, 1.0);",
    "}"
  ].join("\n");

  // the file of tools/phone-model.py: a header, then numbers written as differences, low bytes before high bytes
  function unpack(buffer) {
    const bytes = new Uint8Array(buffer), size = new DataView(buffer).getUint32(0, true);
    const head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + size)));
    const count = head.vertices, stride = 12; // 3 x 16-bit position, 3 x 8-bit normal, material
    const data = new ArrayBuffer(count * stride), at = new Int16Array(data), rest = new Uint8Array(data);
    let p = 4 + size;
    for (let k = 0; k < 3; k++, p += count * 2)
      for (let i = 0, value = 0; i < count; i++) {
        const z = bytes[p + i] | bytes[p + count + i] << 8;
        at[i * stride / 2 + k] = value += (z >> 1) ^ -(z & 1);
      }
    for (let k = 0; k < 3; k++, p += count)
      for (let i = 0, value = 0; i < count; i++) rest[i * stride + 6 + k] = value += bytes[p + i];
    for (let i = 0; i < count; i++) rest[i * stride + 9] = bytes[p + i];
    p += count;
    const index = new (count > 65535 ? Uint32Array : Uint16Array)(head.indices);
    for (let i = 0, next = 0; i < index.length; i++) {
      const back = bytes[p + i] | bytes[p + index.length + i] << 8;
      index[i] = next - back;
      if (!back) next++;
    }
    return { head: head, data: data, index: index };
  }
  function loadModel(url) {
    if (!("DecompressionStream" in window)) return Promise.reject(new Error("no DecompressionStream"));
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    }).then(unpack);
  }

  // the two shaders as one program. Where the browser can, they are built aside and the page goes on moving
  function build(gl, vs, fs) {
    const aside = gl.getExtension("KHR_parallel_shader_compile"), prog = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (s) {
      const sh = gl.createShader(s[0]);
      gl.shaderSource(sh, s[1]);
      gl.compileShader(sh);
      gl.attachShader(prog, sh);
    });
    gl.linkProgram(prog);
    return new Promise(function (done, fail) {
      (function look() {
        if (aside && !gl.isContextLost() && !gl.getProgramParameter(prog, aside.COMPLETION_STATUS_KHR)) setTimeout(look, 10);
        else if (gl.getProgramParameter(prog, gl.LINK_STATUS)) done(prog);
        else fail(new Error("the shaders do not build"));
      })();
    });
  }

  // without its pictures a phone keeps the screen off
  function loadPicture(url) {
    if (!("createImageBitmap" in window)) return Promise.resolve(null);
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.blob();
    }).then(createImageBitmap).catch(function () { return null; });
  }

  // ---------- the big tile of the home page mosaic (data-phone-mode="front") ----------
  // mosaic.js sends "phone-turn" to the photo when its tile is in front and "phone-rest" when it leaves. The model
  // appears exactly over the photo, comes round, starts up and stays so; when the tile leaves it turns its back again and
  // the photo returns. It is made at the first turn. Everything has to fit in the time of the bar, so it starts up faster.
  const TURN = { rest: 0.15, half: 1.15, back: 0.75, haste: 1.35 }; // seconds, and how many times faster
  function pose(t) {
    t -= TURN.rest;
    return ease(t / TURN.half) * Math.PI + (t > TURN.half ? 0.1 * Math.sin((t - TURN.half) * 0.9) : 0);
  }
  function inFront(img) {
    let asked = false, model = null, making = false;
    img.addEventListener("phone-turn", function () {
      asked = true;
      if (model) model.turn();
      else if (!making) {
        making = true;
        viewer(img, function (m) {
          model = m;
          if (asked) model.turn();
        });
      }
    });
    img.addEventListener("phone-rest", function () {
      asked = false;
      if (model) model.rest();
    });
    img.addEventListener("phone-stand", function (e) { // passage.js asks how it stands
      if (model) Object.assign(e.detail, model.stand());
    });
  }

  // ---------- one viewer per photo marked with data-phone ----------
  function viewer(img, made) {
    const cfg = PHONES[img.dataset.phone];
    if (!cfg) return;
    const front = Boolean(made);
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: true });
    if (!gl) return;

    const file = function (name) { return new URL("3d/" + name, img.currentSrc || img.src).href; };
    Promise.all([loadModel(file(cfg.model)), loadPicture(file(cfg.boot)), loadPicture(file(cfg.screen))]).then(function (all) {
      return build(gl, VS.replace(/MATERIALS/g, all[0].head.materials.length), FS).then(function (prog) {
        run(prog, all[0], all[1], all[2]);
      });
    }).catch(function () {});

    function run(prog, model, bootPicture, screenPicture) {
      const wide = model.index.BYTES_PER_ELEMENT > 2; // more vertices than 16 bits can number
      if (wide && !gl.getExtension("OES_element_index_uint")) return;
      gl.useProgram(prog);

      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, model.data, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, model.index, gl.STATIC_DRAW);
      [["aPos", 3, gl.SHORT, 0], ["aNor", 3, gl.BYTE, 6], ["aMat", 1, gl.UNSIGNED_BYTE, 9]].forEach(function (a) {
        const loc = gl.getAttribLocation(prog, a[0]);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, a[1], a[2], false, 12, a[3]);
      });
      const u = {};
      ["uModel", "uViewProj", "uEye", "uAccent", "uTone", "uUnit", "uSize", "uLathe", "uColor", "uSurface", "uScreen",
        "uLens", "uPixel", "uBoot", "uPicture", "uFrame", "uLogo", "uLit"].forEach(function (n) {
        u[n] = gl.getUniformLocation(prog, n);
      });
      const list = function (from) { return [].concat.apply([], model.head.materials.map(function (m) { return m.slice(from, from + 3); })); };
      gl.uniform1f(u.uUnit, model.head.unit);
      gl.uniform1f(u.uSize, 2 / model.head.body[1]);
      gl.uniform2fv(u.uLathe, model.head.lathe);
      gl.uniform4fv(u.uScreen, model.head.screen);
      gl.uniform4fv(u.uLens, model.head.lens);
      gl.uniform3fv(u.uColor, list(0));
      gl.uniform3fv(u.uSurface, list(3));
      gl.uniform3fv(u.uAccent, [1.0, 0.35, 0.0]);
      gl.uniform3fv(u.uTone, cfg.tone);
      gl.enable(gl.DEPTH_TEST);
      gl.clearColor(0, 0, 0, 0);

      // ---------- the screen ----------
      [bootPicture, screenPicture].forEach(function (picture, unit) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, unit && picture ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        if (picture) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, picture);
        else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array(3));
        if (unit && picture) { // the screen is a power of two: smaller copies of it, so it stays clean while it turns
          gl.generateMipmap(gl.TEXTURE_2D);
          const more = gl.getExtension("EXT_texture_filter_anisotropic");
          if (more) gl.texParameterf(gl.TEXTURE_2D, more.TEXTURE_MAX_ANISOTROPY_EXT, 8);
        }
      });
      const boot = BOOT[cfg.boot], works = Boolean(bootPicture && screenPicture), started = boot.count / FPS + STILL + FADE;
      gl.uniform1i(u.uBoot, 0);
      gl.uniform1i(u.uPicture, 1);
      const display = model.head.screen; // in millimetres: middle, and half of its size
      // seconds since it was switched on (below zero it is off), its light, how far above the middle the animation is
      const screen = { time: -1, light: 0, lift: 0 };
      // it switches on the first time it faces the visitor, and stays on
      function live(dt, on) {
        if (screen.time >= 0) screen.time += dt;
        else if (works && on && Math.cos(yaw + Math.PI) > 0.25) screen.time = 0;
        screen.light += ((on && screen.time >= 0 ? 1 : 0) - screen.light) * (1 - Math.exp(-dt * (on ? 7 : 14)));
      }

      // ---------- view ----------
      const camDist = 4.6, fov = 30 * Math.PI / 180;
      let pitch = 0;
      let viewProj = null, ready = false;
      function resize() {
        const dpr = 2; // the models have details thinner than a pixel: always drawn at twice the size
        const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
        const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        gl.viewport(0, 0, w, h);
        // the planes close around the phone: the parts of a model are a hundredth of a millimetre apart
        viewProj = multiply(perspective(fov, w / h, camDist - 1.6, camDist + 1.6), translate(0, 0, -camDist));
        gl.uniform3fv(u.uEye, [0, 0, camDist]);
        gl.uniform1f(u.uPixel, Math.tan(fov / 2) * camDist * model.head.body[1] / h); // millimetres in a pixel
      }
      let yaw = 0; // 0 shows the back, straight, as in the photo; half a circle shows the screen
      function draw() {
        if (!ready) return;
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniformMatrix4fv(u.uModel, false, multiply(rotateX(pitch), rotateY(yaw + Math.PI)));
        gl.uniformMatrix4fv(u.uViewProj, false, viewProj);
        const now = Math.max(0, screen.time), n = Math.min(boot.count - 1, Math.floor(now * FPS));
        gl.uniform4f(u.uFrame, n % boot.columns / boot.columns, Math.floor(n / boot.columns) / boot.rows, 1 / boot.columns, 1 / boot.rows);
        gl.uniform3f(u.uLogo, boot.wide, boot.wide * boot.shape * display[2] / display[3], screen.lift);
        gl.uniform3f(u.uLit, screen.light, Math.max(0, Math.min(1, 1 - (started - now) / FADE)), 1 - 0.72 * screen.light);
        gl.drawElements(gl.TRIANGLES, model.index.length, wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
      }

      // the outline of the model, seen from the camera, is as tall as the photo: this is how much taller the canvas is.
      // The outline is not at the back face but where the rounded back edge ends.
      const body = model.head.body;
      const cover = Math.tan(fov / 2) * (camDist - (body[2] - 2 * model.head.rim) / body[1]);
      canvas.style.height = cover * 100 + "%";
      canvas.style.top = (1 - cover) * 50 + "%";

      let raf = 0, last = 0, visible = true;
      if (front) {
        canvas.className = "mosaic__3d";
        img.after(canvas);
        ready = true;
        let on = false, clock = 0, gone = 0, left = 0, photo = 0;
        const tile = img.closest(".mosaic__tile");
        const step = function (now) {
          raf = 0;
          const dt = Math.min(0.05, (now - (last || now)) / 1000);
          clock += dt;
          last = now;
          yaw = on ? pose(clock) : left + (2 * Math.PI - left) * ease(clock / TURN.back);
          pitch = 0.1 * (1 - Math.cos(yaw)) / 2;
          live(dt * TURN.haste, on);
          if (cfg.logoStays) screen.time = Math.min(screen.time, started - FADE);
          draw();
          if (visible && (on || now < gone)) raf = requestAnimationFrame(step);
          else last = 0;
        };
        const go = function () { if (!raf && visible && on) raf = requestAnimationFrame(step); };
        if ("IntersectionObserver" in window) {
          new IntersectionObserver(function (entries) { visible = entries[0].isIntersecting; go(); }).observe(canvas);
        }
        if ("ResizeObserver" in window) new ResizeObserver(function () { if (on) { resize(); draw(); } }).observe(canvas);
        canvas.addEventListener("webglcontextlost", function () {
          ready = false;
          img.parentNode.classList.remove("is-turning");
          canvas.remove();
        });
        made({
          turn: function () {
            if (!ready) return;
            clearTimeout(photo);
            on = true;
            clock = 0;
            yaw = pitch = 0;
            screen.time = -1;
            screen.light = 0;
            if (tile) { // the tile cuts the phone: the animation goes in the middle of what shows of the screen
              const at = img.getBoundingClientRect(), seen = (tile.getBoundingClientRect().bottom - at.top) / at.height;
              const shows = Math.min(1, seen) * body[1] - (body[1] / 2 - display[1] - display[3]);
              screen.lift = Math.max(0, 1 - shows / (2 * display[3]));
            }
            resize();
            draw();
            img.parentNode.classList.add("is-turning");
            go();
          },
          rest: function () {
            if (!on) return;
            on = false;
            left = yaw;
            clock = 0;
            gone = performance.now() + TURN.back * 1000 + 350; // it keeps moving while it fades
            photo = setTimeout(function () { img.parentNode.classList.remove("is-turning"); }, left > 0.1 ? TURN.back * 1000 : 0);
          },
          stand: function () { return on || raf ? { yaw: yaw, time: screen.time, light: screen.light, lift: screen.lift } : null; }
        });
        return;
      }

      canvas.className = "device-hero__3d";
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", img.alt);
      canvas.tabIndex = 0;
      img.after(canvas);
      resize();
      ready = true;

      // ---------- motion: it comes round to show the screen, and now and then its back again. A drag spins it; left alone,
      // it comes round once more. It also tilts under the mouse, to show the ports, and comes back level ----------
      const ROUND = 2 * Math.PI, LEVEL = 0.12, SCREEN = -Math.PI - 0.5, BACK = -0.35;
      const STAY = { screen: 10, back: 3.2, turn: 1.9 }; // seconds on each side, and to go from one to the other
      const nearest = function (angle, to) { return angle + ROUND * Math.round((to - angle) / ROUND); };
      let speed = 0, dragging = false, loose = false, alone = 0, lastX = 0, lastY = 0, lastMove = 0;
      let clock = 0, from = SCREEN, goal = SCREEN, began = -STAY.turn, stay = started + STAY.screen, showing = true;
      function go(start, end) {
        from = start;
        goal = end;
        began = clock;
      }
      function aim() { return from + (goal - from) * ease((clock - began) / STAY.turn); }

      const tile = window.phoneInTile; // the visitor comes from its tile, and there it stood like this (passage.js)
      if (reduced) {
        yaw = SCREEN;
        pitch = LEVEL;
        if (works) screen.time = started;
        screen.light = works ? 1 : 0;
      } else if (tile) {
        yaw = nearest(tile.yaw, SCREEN);
        pitch = 0.1 * (1 - Math.cos(yaw)) / 2;
        if (works) Object.assign(screen, { time: tile.time, light: tile.light, lift: tile.lift });
      }
      draw();
      img.classList.add("is-replaced");
      img.dispatchEvent(new Event("phone-ready"));

      function frame(now) {
        raf = 0;
        const dt = Math.min(0.05, (now - (last || now)) / 1000);
        last = now;
        clock += dt;
        if (loose && !dragging) {
          speed *= Math.exp(-dt * 1.6);
          yaw += speed * dt;
          alone = Math.abs(speed) < 0.3 ? alone + dt : 0;
          if (alone > 2.5 && !reduced) {
            loose = false;
            showing = true;
            stay = STAY.turn + STAY.screen;
            go(yaw, nearest(SCREEN, yaw));
          }
        } else if (!dragging && !reduced) {
          stay -= dt;
          if (stay < 0) {
            showing = !showing;
            stay = STAY.turn + (showing ? STAY.screen : STAY.back);
            let next = nearest(showing ? SCREEN : BACK, aim());
            if (next > aim() - 1) next -= ROUND; // always round the same way
            go(aim(), next);
          }
          speed += ((aim() + Math.sin(clock * 0.6) * 0.07 - yaw) * 30 - speed * 9.4) * dt;
          yaw += speed * dt;
        }
        if (!dragging) pitch += (LEVEL - pitch) * (1 - Math.exp(-dt * 2.2));
        screen.lift *= Math.exp(-dt * 9);
        live(dt, true);
        draw();
        if (visible && !document.hidden && (!reduced || dragging || Math.abs(speed) > 0.002 || Math.abs(pitch - LEVEL) > 0.002)) {
          raf = requestAnimationFrame(frame);
        } else last = 0;
      }
      function start() {
        if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame);
      }

      canvas.addEventListener("pointerdown", function (e) {
        dragging = loose = true;
        lastX = e.clientX;
        lastY = e.clientY;
        lastMove = performance.now();
        speed = alone = 0;
        canvas.setPointerCapture(e.pointerId);
        canvas.classList.add("is-dragging");
        start();
      });
      canvas.addEventListener("pointermove", function (e) {
        if (!dragging) return;
        const now = performance.now(), dx = e.clientX - lastX;
        const step = dx * 0.011;
        yaw += step;
        if (e.pointerType === "mouse") { // a finger that moves up or down scrolls the page
          pitch = Math.max(-0.95, Math.min(0.95, pitch + (e.clientY - lastY) * 0.009));
        }
        lastY = e.clientY;
        speed = step / Math.max(0.008, (now - lastMove) / 1000);
        lastX = e.clientX;
        lastMove = now;
      });
      const release = function () {
        if (!dragging) return;
        dragging = false;
        if (performance.now() - lastMove > 80) speed = 0; // held still before letting go
        speed = Math.max(-12, Math.min(12, speed));
        canvas.classList.remove("is-dragging");
        start();
      };
      canvas.addEventListener("pointerup", release);
      canvas.addEventListener("pointercancel", release);
      canvas.addEventListener("keydown", function (e) {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        if (!loose) speed = 0;
        loose = true;
        alone = 0;
        speed += e.key === "ArrowLeft" ? -2.5 : 2.5;
        start();
      });

      if ("IntersectionObserver" in window) {
        new IntersectionObserver(function (entries) {
          visible = entries[0].isIntersecting;
          start();
        }).observe(canvas);
      }
      document.addEventListener("visibilitychange", start);
      if ("ResizeObserver" in window) new ResizeObserver(function () { resize(); draw(); }).observe(canvas);
      canvas.addEventListener("webglcontextlost", function () {
        ready = false;
        canvas.remove();
        img.classList.remove("is-replaced");
      });
      start();
    }
  }

  document.querySelectorAll("img[data-phone]").forEach(function (img) {
    if (img.dataset.phoneMode !== "front") viewer(img);
    else if (!reduced) inFront(img);
  });
})();
