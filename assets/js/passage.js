// Opening a phone from its tile on the home page: the colour of the tile fills the screen while the name and the phone
// travel to their places on the phone's own page, then the colour leaves upwards and the page is there. It is a view
// transition between the two pages, asked for only in this case: every other link opens as always, and so does this one
// with reduced motion or in a browser that cannot do it. The script is in the head of both pages, so on the second one it
// runs before anything is drawn.
(function () {
  if (!("onpagereveal" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const root = document.documentElement, NOTE = "passage";
  const FILL = 0.48, WIPE = 0.46, END = 1; // seconds: the colour fills the screen, then leaves it; all is in place

  function store(value) {
    try {
      if (value) sessionStorage.setItem(NOTE, JSON.stringify(value));
      else sessionStorage.removeItem(NOTE);
      return true;
    } catch (e) { return false; } // no storage: the page opens without the passage
  }
  // both pages have to ask for the transition, in a style sheet
  let sheet = null;
  function ask(on) {
    if (sheet) sheet.remove();
    sheet = null;
    if (!on) return;
    sheet = document.createElement("style");
    sheet.textContent = "@view-transition { navigation: auto }";
    document.head.append(sheet);
    getComputedStyle(root).color; // the browser takes note of it now: a page it already has opens before the next frame
  }

  // ---------- leaving the home page ----------
  let leaving = null; // the tile that opens, and what the next page has to know about it
  function forget() {
    if (!leaving) return;
    leaving.tile.classList.remove("is-leaving");
    leaving = null;
    ask(false);
    store(null);
  }
  document.addEventListener("click", function (e) {
    const link = e.target.closest ? e.target.closest(".mosaic__tile--phone > a") : null;
    if (!link || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    forget();
    const tile = link.parentNode;
    leaving = {
      tile: tile,
      note: { to: link.pathname, at: Date.now(), name: tile.querySelector(".mosaic__name").textContent, ink: tile.classList.contains("on-ink") }
    };
    if (!store(leaving.note)) return forget();
    tile.classList.add("is-leaving"); // names the tile, the number and the phone for the transition (site.css)
    // it lights up and straightens at once: the next page may be here before a fade is over
    tile.getAnimations({ subtree: true }).forEach(function (a) {
      if (/color/.test(a.transitionProperty) || (a.transitionProperty === "transform" && a.effect.target === tile)) a.finish();
    });
    ask(true);
  });
  window.addEventListener("pageswap", function (e) {
    if (!leaving) return;
    if (!e.viewTransition) return forget();
    // how the 3D phone stands right now, so that it goes on from there (phone3d.js)
    const stand = {};
    leaving.tile.querySelector("img[data-phone]").dispatchEvent(new CustomEvent("phone-stand", { detail: stand }));
    if ("yaw" in stand) leaving.note.stand = stand;
    store(leaving.note);
  });
  window.addEventListener("pageshow", function (e) { if (e.persisted) forget(); }); // back here with the back button

  // ---------- arriving on the page of the phone ----------
  let note = null;
  try { note = JSON.parse(sessionStorage.getItem(NOTE)); } catch (e) { /* as above */ }
  store(null);
  if (!note || note.to !== location.pathname || Date.now() - note.at > 15000) return;

  ask(true);
  window.phoneInTile = note.stand; // phone3d.js
  const until = document.createElement("link"); // nothing is drawn until the header has been read
  until.rel = "expect";
  until.href = "#phone";
  until.setAttribute("blocking", "render");
  document.head.append(until);

  window.addEventListener("pagereveal", function (e) {
    const change = e.viewTransition;
    const title = document.querySelector(".device__name"), phone = document.getElementById("phone");
    if (!change) return ask(false);
    if (!title || !phone || !title.textContent.endsWith(note.name)) {
      ask(false);
      return change.skipTransition();
    }
    // the part of the title that was the name in the tile: "950 XL" of "Lumia 950 XL"
    const words = title.textContent, number = document.createElement("span");
    number.className = "device__number";
    number.textContent = note.name;
    title.textContent = words.slice(0, -note.name.length);
    title.append(number);
    root.classList.add("is-arriving");
    root.classList.toggle("is-arriving-ink", note.ink);
    change.ready.then(function () { play(phone); }).catch(function () { change.skipTransition(); }); // then just the page
    change.finished.catch(function () {}).then(function () {
      root.classList.remove("is-arriving", "is-arriving-ink", "is-passing");
      title.textContent = words;
      ask(false);
    });
  }, { once: true });

  // ---------- the passage ----------
  const part = function (x) { return Math.max(0, Math.min(1, x)); };
  const mix = function (a, b, k) { return a + (b - a) * k; };
  const swing = function (x) { x = part(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(2 - 2 * x, 3) / 2; };

  // where a snapshot is and how large, from the size and the transform the browser gives it (which turns around the middle)
  function place(style) {
    const m = new DOMMatrix(style.transform === "none" ? "" : style.transform);
    const w = parseFloat(style.width), h = parseFloat(style.height);
    return { x: m.e + w / 2 * (1 - m.a), y: m.f + h / 2 * (1 - m.d), w: w * m.a, h: h * m.d };
  }
  function play(phone) {
    const group = function (name) { return "::view-transition-group(" + name + ")"; };
    const now = function (name) { return place(getComputedStyle(root, group(name))); };
    // the browser would move each snapshot by itself: where it starts from is the first frame of its animation
    const before = function (name) {
      const own = document.getAnimations().find(function (a) { return a.effect && a.effect.pseudoElement === group(name); });
      const start = place(own.effect.getKeyframes()[0]);
      own.cancel();
      if (!(start.w > 0 && start.h > 0)) throw new Error("no starting place");
      return start;
    };
    const all = getComputedStyle(root, "::view-transition"), W = parseFloat(all.width), H = parseFloat(all.height);
    const tile = now("tile"), n0 = before("number"), p0 = before("phone"), n1 = now("number"), p1 = now("phone");

    root.classList.add("is-passing"); // now the colour is as large as the screen, and a transform makes it the tile again

    // one keyframe every sixtieth of a second. Nearly all of them are transforms and opacities: the graphics card moves
    // those, also while the page is busy with its 3D model
    function film(what, name, frame) {
      const frames = [];
      for (let i = 0; i <= 60 * END; i++) frames.push(frame(i / 60));
      return root.animate(frames, { duration: END * 1000, fill: "both", pseudoElement: "::view-transition-" + what + "(" + name + ")" });
    }
    const box = function (r, w, h) {
      return "translate(" + r.x.toFixed(2) + "px, " + r.y.toFixed(2) + "px) scale(" + (r.w / w).toFixed(5) + ", " + (r.h / h).toFixed(5) + ")";
    };
    const colour = function (t) { // the colour: from the tile to the whole screen, then up and away
      const k = swing(t / FILL);
      return { x: mix(tile.x, 0, k), y: mix(tile.y, 0, k) - H * swing((t - FILL) / WIPE), w: mix(tile.w, W, k), h: mix(tile.h, H, k) };
    };
    const flying = function (t) { // the phone: sideways first, then up and in size
      const kx = swing(t / 0.72), k = swing((t - 0.06) / 0.92), w = mix(p0.w, p1.w, k), h = mix(p0.h, p1.h, k);
      return { x: mix(p0.x + p0.w / 2, p1.x + p1.w / 2, kx) - w / 2, y: mix(p0.y + p0.h / 2, p1.y + p1.h / 2, k) - h / 2, w: w, h: h };
    };

    // the page comes up under the colour. Its picture does, not the page: Firefox would lose the number and the phone
    const below = function (t) { return 46 * Math.pow(1 - part((t - FILL) / (END - FILL)), 3); };

    film("group", "tile", function (t) { return { transform: box(colour(t), W, H) }; });
    film("old", "tile", function (t) { return { opacity: 1 - part(t / 0.16) }; });
    film("old", "root", function (t) { return { opacity: t < FILL ? 1 : 0 }; });
    film("new", "root", function (t) { return { opacity: t < FILL ? 0 : 1, transform: "translateY(" + below(t).toFixed(2) + "px)" }; });

    // the number comes up with the page, next to the rest of the title. It is dark on the colour and light on the page: it
    // changes when the edge of the colour passes over it
    let edge = FILL;
    while (edge < FILL + WIPE && H * (1 - swing((edge - FILL) / WIPE)) > n1.y + n1.h / 2 + below(edge)) edge += 0.002;
    film("group", "number", function (t) {
      const k = swing(t / 0.56), w = mix(n0.w, n1.w, k), h = w * n1.h / n1.w;
      const foot = mix(n0.y + n0.h, n1.y + n1.h + below(t), k);
      return { transform: box({ x: mix(n0.x, n1.x, k), y: foot - h, w: w, h: h }, n1.w, n1.h) };
    });
    film("old", "number", function (t) { return { opacity: 1 - part((t - edge) / 0.05 + 0.5) }; });
    film("new", "number", function (t) { return { opacity: part((t - edge) / 0.05 + 0.5) }; });

    // the phone is cut by the tile, and then by the colour that grows, until the screen is full
    film("group", "phone", function (t) { return { transform: box(flying(t), p1.w, p1.h) }; });
    film("image-pair", "phone", function (t) {
      if (t >= FILL) return { clipPath: "inset(-60%)" };
      const p = flying(t), c = colour(t);
      const cut = [(c.y - p.y) / p.h, (p.x + p.w - c.x - c.w) / p.w, (p.y + p.h - c.y - c.h) / p.h, (c.x - p.x) / p.w];
      return { clipPath: "inset(" + cut.map(function (v) { return (Math.max(-0.6, v) * 100).toFixed(2) + "%"; }).join(" ") + ")" };
    });
    // its picture from the tile stays until the 3D model of this page is ready, or until it has landed
    let swapped = false;
    const picture = root.animate({ opacity: [1, 1] }, { duration: END * 1000, fill: "both", pseudoElement: "::view-transition-old(phone)" });
    const swap = function () {
      if (swapped) return;
      swapped = true;
      root.animate({ opacity: [1, 0] }, { duration: 120, fill: "both", pseudoElement: "::view-transition-old(phone)" });
      picture.cancel();
    };
    if (phone.querySelector(".is-replaced")) swap();
    else phone.addEventListener("phone-ready", swap, true);
    setTimeout(swap, END * 1000 - 130);
  }
})();
