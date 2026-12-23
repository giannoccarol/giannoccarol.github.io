// The Android ROMs mosaic on the home page: one phone stands in the big tile and, every few seconds, all the
// tiles glide to a new arrangement with the next phone in front. The grid is full in every arrangement. The
// clock is the bar at the foot of the big tile (a CSS animation): it stops while the pointer or the keyboard is
// on the tiles, off screen, and with the stop button. The buttons above the tiles bring a phone to the front.
// With reduced motion nothing moves by itself and the buttons change the arrangement at once.
(function () {
  const mosaic = document.getElementById("mosaic");
  const picks = document.querySelector(".picks");
  if (!mosaic || !picks) return;
  const phones = [...mosaic.querySelectorAll(".mosaic__tile--phone")];
  const tools = [...mosaic.querySelectorAll(".mosaic__tile--tool")];
  const buttons = [...picks.querySelectorAll("[data-pick]")];
  const stop = picks.querySelector(".picks__stop");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  // One arrangement per phone in front, as [column, row]: the big tile (6 x 4), the other phones in page order
  // (2 x 3 each), the apps and tools (2 x 2 each) on a 12 x 6 grid; on phones 4 x 3, 2 x 3 and 2 x 2 on 4 x 15.
  const WIDE = [
    { front: [0, 0], phones: [[6, 0], [8, 0], [6, 3], [8, 3]], tools: [[0, 4], [2, 4], [4, 4], [10, 0], [10, 2], [10, 4]] },
    { front: [6, 0], phones: [[2, 0], [4, 0], [2, 3], [4, 3]], tools: [[0, 0], [0, 2], [0, 4], [6, 4], [8, 4], [10, 4]] },
    { front: [2, 2], phones: [[8, 0], [10, 0], [8, 3], [10, 3]], tools: [[0, 0], [2, 0], [4, 0], [6, 0], [0, 2], [0, 4]] },
    { front: [4, 0], phones: [[0, 0], [2, 0], [0, 3], [2, 3]], tools: [[4, 4], [6, 4], [8, 4], [10, 4], [10, 0], [10, 2]] },
    { front: [6, 2], phones: [[0, 0], [2, 0], [0, 3], [2, 3]], tools: [[4, 0], [6, 0], [8, 0], [10, 0], [4, 2], [4, 4]] }
  ];
  const NARROW = [
    { front: [0, 0], phones: [[0, 3], [2, 3], [0, 6], [2, 6]] },
    { front: [0, 0], phones: [[0, 3], [2, 3], [0, 6], [2, 6]] },
    { front: [0, 3], phones: [[0, 0], [2, 0], [0, 6], [2, 6]] },
    { front: [0, 3], phones: [[0, 0], [2, 0], [0, 6], [2, 6]] },
    { front: [0, 6], phones: [[0, 0], [2, 0], [0, 3], [2, 3]] }
  ];

  let front = 0, turn = 0;

  function place(tile, wide, narrow, delay) {
    const set = (name, value) => tile.style.setProperty(name, value);
    set("--x", wide[0]);
    set("--y", wide[1]);
    if (narrow) {
      set("--a", narrow[0]);
      set("--b", narrow[1]);
    }
    set("--d", `${delay}s`);
  }

  // the 3D model takes the photo's place once the big tile has settled (assets/js/phone3d.js listens on the photo)
  function model(tile, name) {
    const photo = tile.querySelector("img[data-phone]");
    if (photo) photo.dispatchEvent(new Event(name));
  }
  function settle() {
    clearTimeout(turn);
    if (reduced.matches || !mosaic.classList.contains("is-moving")) return;
    turn = setTimeout(() => model(phones[front], "phone-turn"), 1000);
  }

  function show(next) {
    if (next === front) return;
    clearTimeout(turn);
    model(phones[front], "phone-rest");
    front = next;
    const wide = WIDE[front], narrow = NARROW[front];
    let slot = 0;
    phones.forEach((tile, i) => {
      const on = i === front;
      tile.classList.toggle("is-front", on);
      if (on) place(tile, wide.front, narrow.front, 0);
      else {
        place(tile, wide.phones[slot], narrow.phones[slot], 0.05 * (slot + 1));
        slot += 1;
      }
    });
    tools.forEach((tile, i) => place(tile, wide.tools[i], null, 0.08 + 0.05 * i));
    buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === front)));
    settle();
  }

  // ---------- what keeps the clock still ----------
  const why = new Set();
  function hold(reason, on) {
    if (on) why.add(reason);
    else why.delete(reason);
    mosaic.classList.toggle("is-held", why.size > 0);
    mosaic.classList.toggle("is-away", why.has("away"));
  }

  mosaic.addEventListener("animationend", (e) => {
    if (e.animationName === "mosaic-fill") show((front + 1) % phones.length);
  });
  mosaic.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") hold("pointer", true); });
  mosaic.addEventListener("pointerleave", () => hold("pointer", false));
  mosaic.addEventListener("focusin", (e) => { if (e.target.matches(":focus-visible")) hold("focus", true); });
  mosaic.addEventListener("focusout", () => hold("focus", false));
  // a finger on the tiles: they wait a little, so the tile under it does not leave before the tap
  let finger = 0;
  mosaic.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse") return;
    clearTimeout(finger);
    hold("finger", true);
    finger = setTimeout(() => hold("finger", false), 3000);
  });

  buttons.forEach((b, i) => b.addEventListener("click", () => show(i)));

  function moving() {
    const on = !reduced.matches && stop.getAttribute("aria-pressed") !== "true";
    mosaic.classList.toggle("is-moving", on);
    if (on) settle();
    else {
      clearTimeout(turn);
      model(phones[front], "phone-rest");
    }
  }
  stop.addEventListener("click", () => {
    stop.setAttribute("aria-pressed", String(stop.getAttribute("aria-pressed") !== "true"));
    moving();
  });
  reduced.addEventListener("change", moving);

  picks.hidden = false;
  if (!("IntersectionObserver" in window)) {
    moving();
    return;
  }
  hold("away", true);
  let seen = false;
  new IntersectionObserver((entries) => {
    const on = entries[0].isIntersecting;
    hold("away", !on);
    if (on && !seen) {
      seen = true;
      moving();
    }
  }, { rootMargin: "-20% 0px -20% 0px" }).observe(mosaic);
})();
