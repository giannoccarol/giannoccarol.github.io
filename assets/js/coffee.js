// "Get me a coffee" on the ROM and app pages: draws the cups in the tiles and opens PayPal with the chosen amount. The
// section stays hidden without JavaScript or while LINK is empty. tools/coffee-link.py fills LINK.
//
// The PayPal name never stands in the pages or here as readable text: programs that collect payment links look for
// "paypal.me/..." in the source and find nothing. The address is put together only when a person presses a tile.
// This keeps simple bots away, not a person: whoever presses sees it, as they have to.
(function () {
  const section = document.querySelector(".coffee");
  const LINK = [109, 71, 93, 83, 83, 62, 36, 21, 48, 1, 9, 0, 26, 31, 96, 107, 99, 119];
  if (!section || !LINK.length) return;
  const key = (i) => i * 7 + 33;
  // clicks made by scripts, and browsers driven by a program, get nothing
  const person = (event) => event.isTrusted && !navigator.webdriver;

  function address(amount) {
    const name = LINK.map((code, i) => String.fromCharCode(code ^ (key(i) & 127))).join("");
    return ["https:/", ["paypal", "me"].join("."), name].concat(amount ? amount + "EUR" : []).join("/");
  }

  // ---------- drawings: a tile is 282 by 230, over the same field of dots as the home page ----------
  const W = 282, H = 230, STEP = 16, RIGHT = 260, FLOOR = 206;

  // steam: the dots of the field that lie along a waving line, bigger and brighter near the cup
  function steam(lines, from, to, keep) {
    let out = "";
    for (let y = STEP / 2; y < H; y += STEP) {
      if (y < to || y > from) continue;
      const up = (from - y) / (from - to);
      for (let x = STEP / 2; x < W; x += STEP) {
        const wave = (6 + 8 * up) * Math.sin((from - y) / 24 + 0.5);
        const near = Math.max(...lines.map((line) => Math.exp(-(((x - line - wave) / 11.5) ** 2))));
        const k = near * (1 - 0.68 * up);
        if (k < 0.18) continue;
        out += `<circle class="coffee__steam${x < keep ? " is-wide" : ""}" cx="${x}" cy="${y}" r="${(1.4 + 3.8 * k).toFixed(1)}"` +
          ` style="opacity:${Math.min(1, 0.3 + k).toFixed(2)};animation-delay:${(up * 1.9 - 3).toFixed(2)}s"/>`;
      }
    }
    return out;
  }

  const drink = (clip, x, y, w, h, rest, full) =>
    `<g clip-path="url(#coffee-${clip})"><rect class="coffee__drink" x="${x}" y="${y}" width="${w}" height="${h}" style="--rest:${rest}px;--full:${full}px"/></g>`;
  const clip = (id, d) => `<clipPath id="coffee-${id}"><path d="${d}"/></clipPath>`;
  const CUP = "M190 264h136v34a52 52 0 0 1-52 52h-32a52 52 0 0 1-52-52z";
  let foam = "";
  for (let x = 208; x <= 308; x += 20) foam += `<circle cx="${x}" cy="250" r="7"/>`;
  for (let x = 228; x <= 288; x += 20) foam += `<circle cx="${x}" cy="231" r="6"/>`;

  // edge: the x of the drawing that lands on RIGHT; scale: its size; its saucer (y 373) lands on FLOOR
  const CUPS = {
    espresso: {
      edge: 344, scale: 0.78, steam: steam([208.5], 130, 40, 0),
      clip: clip("espresso", "M244 298h68v18a26 26 0 0 1-26 26h-16a26 26 0 0 1-26-26z"),
      fill: drink("espresso", 240, 298, 80, 50, 16, 3),
      line: "M236 290h84v26a34 34 0 0 1-34 34h-16a34 34 0 0 1-34-34zM320 300h7a14 14 0 0 1 0 28h-9M220 373h116",
    },
    cappuccino: {
      edge: 356, scale: 0.7, steam: steam([173, 214], 96, 14, 196),
      clip: clip("cappuccino", "M198 272h120v26a44 44 0 0 1-44 44h-32a44 44 0 0 1-44-44z"),
      fill: drink("cappuccino", 190, 272, 136, 80, 26, 3) + `<g fill="#fff" stroke="currentColor" stroke-width="3.6">${foam}</g>`,
      line: CUP + "M326 278h8a19 19 0 0 1 0 38h-10M190 373h136",
    },
    moka: {
      edge: 346, scale: 0.66, steam: steam([253.4], 65, 2, 0),
      clip: clip("moka-top", "M215 178h94l-11.5 68h-71z") + clip("moka-base", "M227 283h70l15 81h-100z"),
      fill: drink("moka-top", 210, 178, 104, 70, 70, 14) + drink("moka-base", 208, 283, 108, 84, 22, 66),
      line: "M206 170h112l-14 84h-84zM220 254h84v20h-84zM220 274h84l18 99h-120zM250 170v-17h24v17M318 170l28 17-32 12M210 186h-34v70",
    },
    // any amount: an empty cup made of dots, filled by whoever chooses it
    empty: {
      edge: 356, scale: 0.7, steam: "", dots: ' stroke-linecap="round" stroke-dasharray="0 11.4"',
      clip: clip("empty", "M200 274h116v24a42 42 0 0 1-42 42h-32a42 42 0 0 1-42-42z"),
      fill: drink("empty", 190, 272, 136, 80, 80, 4),
      line: CUP + "M337 280a19 19 0 0 1-2 36M190 373h137",
    },
  };

  section.querySelectorAll("button[data-cup]").forEach((tile) => {
    const cup = CUPS[tile.dataset.cup];
    const id = "coffee-dots-" + tile.dataset.cup;
    tile.insertAdjacentHTML("beforeend", `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">
<defs><pattern id="${id}" width="${STEP}" height="${STEP}" patternUnits="userSpaceOnUse"><circle class="coffee__dot" cx="8" cy="8" r="1.2"/></pattern>
<linearGradient id="${id}-fade"><stop offset=".3" stop-color="#000"/><stop offset=".65" stop-color="#fff"/></linearGradient>
<mask id="${id}-mask"><rect width="${W}" height="${H}" fill="url(#${id}-fade)"/></mask>${cup.clip}</defs>
<rect width="${W}" height="${H}" fill="url(#${id})" mask="url(#${id}-mask)"/>${cup.steam}
<g transform="translate(${(RIGHT - cup.edge * cup.scale).toFixed(1)} ${(FLOOR - 373 * cup.scale).toFixed(1)}) scale(${cup.scale})">${cup.fill}
<path d="${cup.line}" fill="none" stroke="currentColor" stroke-width="${(4.6 / cup.scale).toFixed(1)}"${cup.dots || ""}/></g></svg>`);

    tile.addEventListener("click", (event) => {
      if (person(event)) window.open(address(tile.dataset.amount), "_blank", "noopener,noreferrer");
    });
  });

  section.hidden = false;
})();
