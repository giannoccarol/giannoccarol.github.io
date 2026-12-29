// Rows of tiles that take turns, on the home page: the phones of the Android ROMs mosaic, the Android apps and the desktop
// apps. One tile is big; every few seconds the next one opens and the others slide to make room. The clock is the bar at
// the foot of the big tile (a CSS animation): it stops while the pointer or the keyboard is on the tiles, off screen, and
// with the stop button. The buttons above the tiles open one of them. With reduced motion nothing moves by itself and the
// buttons change the arrangement at once.
(function () {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  // list: the row; picks: its buttons; place(tiles, front): writes the numbers the styles use to place the tiles;
  // rest(tile) and settle(tile): what a tile does before it leaves the big place, and once it stands there
  function turns(list, picks, tiles, place, rest, settle) {
    const buttons = [...picks.querySelectorAll("[data-pick]")];
    const stop = picks.querySelector(".picks__stop");
    let front = 0;

    function show(next) {
      if (next === front) return;
      rest(tiles[front]);
      front = next;
      tiles.forEach((tile, i) => tile.classList.toggle("is-front", i === front));
      place(tiles, front);
      buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === front)));
      if (list.classList.contains("is-moving")) settle(tiles[front]);
    }

    // ---------- what keeps the clock still ----------
    const why = new Set();
    function hold(reason, on) {
      if (on) why.add(reason);
      else why.delete(reason);
      list.classList.toggle("is-held", why.size > 0);
      list.classList.toggle("is-away", why.has("away"));
    }

    list.addEventListener("animationend", (e) => {
      if (e.animationName === "mosaic-fill") show((front + 1) % tiles.length);
    });
    list.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") hold("pointer", true); });
    list.addEventListener("pointerleave", () => hold("pointer", false));
    list.addEventListener("focusin", (e) => { if (e.target.matches(":focus-visible")) hold("focus", true); });
    list.addEventListener("focusout", () => hold("focus", false));
    // a finger on the tiles: they wait a little, so the tile under it does not leave before the tap
    let finger = 0;
    list.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse") return;
      clearTimeout(finger);
      hold("finger", true);
      finger = setTimeout(() => hold("finger", false), 3000);
    });

    buttons.forEach((b, i) => b.addEventListener("click", () => show(i)));

    function moving() {
      const on = !reduced.matches && stop.getAttribute("aria-pressed") !== "true";
      list.classList.toggle("is-moving", on);
      if (on) settle(tiles[front]);
      else rest(tiles[front]);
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
    }, { rootMargin: "-20% 0px -20% 0px" }).observe(list);
  }

  // ---------- the phones ----------
  // On wide screens they keep the order of the page: four columns for the one in the big tile, two for the others. On
  // phones the big tile is first, as wide as the page (4 x 3 cells), and the others follow in pairs (2 x 3 each).
  function placePhones(phones, front) {
    let column = 0, pair = 0;
    phones.forEach((tile, i) => {
      const on = i === front;
      tile.style.setProperty("--x", column);
      tile.style.setProperty("--a", on ? 0 : 2 * (pair % 2));
      tile.style.setProperty("--b", on ? 0 : 3 + 3 * Math.floor(pair / 2));
      column += on ? 4 : 2;
      if (!on) pair += 1;
    });
  }

  // the 3D model takes the photo's place once the big tile has settled (assets/js/phone3d.js listens on the photo)
  let turn = 0;
  function model(tile, name) {
    const photo = tile.querySelector("img[data-phone]");
    if (photo) photo.dispatchEvent(new Event(name));
  }
  function phoneRests(tile) {
    clearTimeout(turn);
    model(tile, "phone-rest");
  }
  function phoneSettles(tile) {
    clearTimeout(turn);
    turn = setTimeout(() => model(tile, "phone-turn"), 1000);
  }

  // ---------- the apps ----------
  // --f: 1 if the big tile comes before this one; --n: how many small ones do (the shelf in site.css)
  function placeApps(apps, front) {
    apps.forEach((tile, i) => {
      tile.style.setProperty("--f", i > front ? 1 : 0);
      tile.style.setProperty("--n", i > front ? i - 1 : i);
    });
  }

  const nothing = () => {};
  const mosaic = document.getElementById("mosaic");
  const phones = mosaic && mosaic.previousElementSibling;
  if (phones && phones.matches(".picks")) {
    turns(mosaic, phones, [...mosaic.querySelectorAll(".mosaic__tile--phone")], placePhones, phoneRests, phoneSettles);
  }
  document.querySelectorAll(".shelf").forEach((shelf) => {
    const picks = shelf.previousElementSibling;
    if (picks && picks.matches(".picks")) turns(shelf, picks, [...shelf.querySelectorAll(".tile")], placeApps, nothing, nothing);
  });
})();
