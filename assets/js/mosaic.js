// The Android ROMs mosaic on the home page: the phones stand in a row, one of them in the big tile. Every few seconds the
// next one opens and the others slide to make room. The clock is the bar at the foot of the big tile (a CSS animation): it
// stops while the pointer or the keyboard is on the tiles, off screen, and with the stop button. The buttons above the
// tiles open a phone. With reduced motion nothing moves by itself and the buttons change the arrangement at once.
(function () {
  const mosaic = document.getElementById("mosaic");
  const picks = document.querySelector(".picks");
  if (!mosaic || !picks) return;
  const phones = [...mosaic.querySelectorAll(".mosaic__tile--phone")];
  const buttons = [...picks.querySelectorAll("[data-pick]")];
  const stop = picks.querySelector(".picks__stop");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  let front = 0, turn = 0;

  // On wide screens the phones keep the order of the page: four columns for the one in the big tile, two for the others.
  // On phones the big tile is first, as wide as the page (4 x 3 cells), and the others follow in pairs (2 x 3 each).
  function arrange() {
    let column = 0, pair = 0;
    phones.forEach((tile, i) => {
      const on = i === front;
      tile.classList.toggle("is-front", on);
      tile.style.setProperty("--x", column);
      tile.style.setProperty("--a", on ? 0 : 2 * (pair % 2));
      tile.style.setProperty("--b", on ? 0 : 3 + 3 * Math.floor(pair / 2));
      column += on ? 4 : 2;
      if (!on) pair += 1;
    });
    buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === front)));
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
    arrange();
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
