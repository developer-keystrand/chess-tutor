// The board: draws a position and reports the moves he makes. It knows nothing about puzzles.

export const NAMES = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };

export function createBoard(root, { legalMoves, onMove }) {
  let flipped = false, selected = null, targets = [], enabled = false, drag = null;
  const pieces = new Map(); // square -> element
  const squares = new Map();

  root.replaceChildren();
  for (let i = 0; i < 64; i++) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "square";
    root.append(b);
  }
  const cells = [...root.children];

  const at = (square) => {
    const col = square.charCodeAt(0) - 97, row = 8 - Number(square[1]);
    return flipped ? [7 - col, 7 - row] : [col, row];
  };
  const place = (el, square) => {
    const [x, y] = at(square);
    el.style.transform = `translate(${x * 100}%, ${y * 100}%)`;
  };
  function squareAt(e) {
    const r = root.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * 8), y = Math.floor(((e.clientY - r.top) / r.height) * 8);
    if (x < 0 || y < 0 || x > 7 || y > 7) return null;
    return cells[y * 8 + x].dataset.square;
  }
  const label = (square) => {
    const el = pieces.get(square);
    const what = el ? `, ${el.dataset.color === "w" ? "white" : "black"} ${NAMES[el.dataset.type]}` : "";
    squares.get(square).setAttribute("aria-label", square + what);
  };

  function setPiece(square, color, type) {
    const el = document.createElement("img");
    el.className = "piece";
    el.alt = "";
    el.draggable = false;
    el.dataset.color = color;
    el.dataset.type = type;
    el.src = `pieces/${color}${type.toUpperCase()}.svg`;
    place(el, square);
    root.append(el);
    pieces.set(square, el);
  }

  function show(fen, side) {
    flipped = side === "b";
    drag = null;
    clear();
    mark("wrong", []);
    for (const el of pieces.values()) el.remove();
    pieces.clear();
    squares.clear();
    cells.forEach((cell, i) => {
      const x = i % 8, y = Math.floor(i / 8);
      const col = flipped ? 7 - x : x, row = flipped ? 7 - y : y;
      const square = String.fromCharCode(97 + col) + (8 - row);
      cell.dataset.square = square;
      cell.className = `square ${(col + row) % 2 ? "dark" : "light"}`;
      cell.dataset.rank = x === 0 ? square[1] : "";
      cell.dataset.file = y === 7 ? square[0] : "";
      squares.set(square, cell);
    });
    fen.split(" ")[0].split("/").forEach((line, row) => {
      let col = 0;
      for (const ch of line) {
        if (/\d/.test(ch)) { col += Number(ch); continue; }
        setPiece(String.fromCharCode(97 + col) + (8 - row), ch === ch.toUpperCase() ? "w" : "b", ch.toLowerCase());
        col++;
      }
    });
    for (const s of squares.keys()) label(s);
  }

  /** Slide a move already known to be legal, including castling, en passant and promotion. */
  function play(uci) {
    clear();
    const from = uci.slice(0, 2), to = uci.slice(2, 4), el = pieces.get(from);
    const slide = (a, b) => {
      const p = pieces.get(a);
      pieces.get(b)?.remove();
      pieces.delete(a);
      pieces.set(b, p);
      place(p, b);
      label(a);
      label(b);
    };
    const type = el.dataset.type;
    if (type === "p" && from[0] !== to[0] && !pieces.has(to)) {
      const taken = to[0] + from[1];
      pieces.get(taken)?.remove();
      pieces.delete(taken);
      label(taken);
    }
    slide(from, to);
    if (type === "k" && from[0] === "e" && (to[0] === "g" || to[0] === "c")) {
      if (to[0] === "g") slide(`h${to[1]}`, `f${to[1]}`);
      else slide(`a${to[1]}`, `d${to[1]}`);
    }
    if (uci[4]) {
      el.dataset.type = uci[4];
      el.src = `pieces/${el.dataset.color}${uci[4].toUpperCase()}.svg`;
      label(to);
    }
    mark("last", [from, to]);
  }

  function mark(name, list) {
    for (const c of cells) c.classList.remove(name);
    for (const s of list) squares.get(s).classList.add(name);
  }
  function clear() {
    selected = null;
    targets = [];
    for (const c of cells) c.classList.remove("selected", "target", "capture", "hint", "over");
  }
  function select(square) {
    const moves = legalMoves(square);
    clear();
    if (moves.length === 0) return false;
    selected = square;
    targets = moves.map((m) => m.to);
    squares.get(square).classList.add("selected");
    for (const t of targets) squares.get(t).classList.add(pieces.has(t) ? "capture" : "target");
    return true;
  }
  function choose(square) {
    if (!enabled) return;
    if (selected && targets.includes(square)) {
      const from = selected;
      clear();
      onMove(from, square);
    } else if (square === selected) clear();
    else select(square);
  }

  // Touch and mouse: a short press is a tap, moving further is a drag.
  root.addEventListener("pointerdown", (e) => {
    if (!enabled || drag || !e.isPrimary || e.button > 0) return;
    const square = squareAt(e);
    if (!square) return;
    e.preventDefault();
    if (selected && targets.includes(square)) { choose(square); return; }
    const again = square === selected;
    if (!again && !select(square)) return;
    root.setPointerCapture(e.pointerId);
    drag = { square, el: pieces.get(square), id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, again };
  });
  root.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    drag.moved = true;
    const r = root.getBoundingClientRect(), size = r.width / 8;
    drag.el.classList.add("dragging");
    drag.el.style.transform = `translate(${e.clientX - r.left - size / 2}px, ${e.clientY - r.top - size * 0.8}px) scale(1.35)`;
    for (const c of cells) c.classList.remove("over");
    const over = squareAt(e);
    if (over && targets.includes(over)) squares.get(over).classList.add("over");
  });
  const release = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { square, el, moved, again } = drag;
    drag = null;
    el.classList.remove("dragging");
    place(el, square);
    if (!moved) { if (again) clear(); return; }
    const to = e.type === "pointerup" ? squareAt(e) : null;
    if (to && targets.includes(to)) choose(to);
    else clear();
  };
  root.addEventListener("pointerup", release);
  root.addEventListener("pointercancel", release);
  // Keyboard and screen readers send a click with no pointer press.
  root.addEventListener("click", (e) => {
    const square = e.target.closest(".square")?.dataset.square;
    if (e.detail === 0 && square) choose(square);
  });

  return {
    show, play, mark, clear,
    enable(on) { enabled = on; if (!on) clear(); },
    hint(square) { clear(); squares.get(square).classList.add("hint"); },
    kingSquare: (color) => [...pieces].find(([, el]) => el.dataset.type === "k" && el.dataset.color === color)[0],
  };
}
