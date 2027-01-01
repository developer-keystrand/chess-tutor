// The screens for a game against the computer: choosing a level, and playing.
import { createBoard, NAMES } from "./board.js";
import { startEngine } from "./engine.js";
import { createGame, loadGame, saveGame } from "./game.js";
import { chooseMove, LEVELS } from "./opponent.js";

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const MIN_THINK = 700; // so the computer's move doesn't appear at the same moment as yours

const ENDINGS = {
  checkmate: { won: "Checkmate. You won!", lost: "Checkmate. The computer won." },
  resigned: { lost: "You resigned." },
  stalemate: { drawn: "A draw: stalemate. There's no legal move, but the king isn't in check." },
  material: { drawn: "A draw: neither side has enough pieces left for checkmate." },
  repetition: { drawn: "A draw: the same position came up three times." },
  fifty: { drawn: "A draw: 50 moves each without a capture or a pawn move." },
};

/** onFinish: called once when a game is played to its end, not when it's resigned. Returns what to say was earned. */
export function createGameScreen({ showScreen, askPromotion, onFinish }) {
  let game = loadGame(localStorage);
  let engine = null; // a promise, once a game has needed it
  let turn = 0; // goes up whenever the game moves on or is left, so old moves and animations stop

  const board = createBoard($("gameBoard"), {
    legalMoves: (square) => game.legalMoves(square),
    onMove,
  });

  LEVELS.forEach((level, i) => {
    const label = document.createElement("label");
    label.className = "choice";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "level";
    input.value = i;
    input.checked = i === (game?.level ?? 0);
    const text = document.createElement("span");
    const name = document.createElement("b");
    name.textContent = level.name;
    const about = document.createElement("small");
    about.textContent = level.about;
    text.append(name, about);
    label.append(input, text);
    $("levels").append(label);
  });
  const chosen = (name) => document.querySelector(`input[name="${name}"]:checked`).value;

  function message(text, kind = "") {
    $("gameMessage").textContent = text;
    $("gameMessage").className = kind;
  }

  function save() {
    try {
      saveGame(localStorage, game);
    } catch {
      message("This game couldn't be saved. This phone may be out of space.", "bad");
    }
  }

  /** One side's row: the pieces it has taken, and its lead if it's ahead. */
  function showScore(id, pieces, color, lead) {
    const images = pieces.map((type, i) => {
      const img = document.createElement("img");
      img.src = `pieces/${color}${type.toUpperCase()}.svg`;
      img.alt = NAMES[type];
      if (i > 0 && pieces[i - 1] !== type) img.className = "new"; // a gap between kinds
      return img;
    });
    const points = document.createElement("b");
    if (lead > 0) points.textContent = `+${lead}`;
    $(id).replaceChildren(...images, points);
  }

  function showScores() {
    const { taken, lost, lead } = game.score;
    const [mine, theirs] = game.side === "w" ? ["w", "b"] : ["b", "w"];
    showScore("yourScore", taken, theirs, lead);
    showScore("computerScore", lost, mine, -lead);
  }

  function showGame() {
    turn++;
    showScreen("game");
    $("gameTitle").textContent = LEVELS[game.level].name;
    message("");
    $("gameEarned").textContent = "";
    board.show(game.fen, game.side);
    const last = game.moves.at(-1);
    board.mark("last", last ? [last.slice(0, 2), last.slice(2, 4)] : []);
    nextTurn();
  }

  /** Hand over to whoever moves next, or show how the game ended. */
  function nextTurn() {
    const { result } = game;
    showScores();
    board.mark("check", game.inCheck ? [board.kingSquare(game.fen.split(" ")[1])] : []);
    board.enable(game.yourTurn);
    $("retry").hidden = true;
    $("resign").hidden = Boolean(result);
    $("newGame").hidden = !result;
    if (result) {
      $("gameTurn").textContent = "Game over";
      message(ENDINGS[result.reason][result.outcome], { won: "good", lost: "bad" }[result.outcome]);
    } else if (game.yourTurn) {
      $("gameTurn").textContent = `Your turn. You play ${game.side === "w" ? "White" : "Black"}.`;
      if (game.inCheck) message("You're in check.", "bad");
    } else computerMove();
  }

  async function onMove(from, to) {
    const mine = turn;
    let uci = from + to;
    if (game.legalMoves(from).some((m) => m.to === to && m.promotion)) {
      const piece = await askPromotion(game.side);
      if (!piece || mine !== turn) return;
      uci += piece;
    }
    message("");
    play(uci);
  }

  function play(uci) {
    if (!game.move(uci)) return;
    turn++;
    board.play(uci);
    save();
    nextTurn();
    if (game.result) $("gameEarned").textContent = onFinish({ level: game.level, outcome: game.result.outcome });
  }

  async function askEngine() {
    try {
      engine ??= startEngine();
      const { score } = await engine;
      return await score(game.moves, LEVELS[game.level].depth);
    } catch (error) {
      engine = null; // start a new one next time
      throw error;
    }
  }

  async function computerMove() {
    const mine = turn;
    const asked = Date.now();
    $("gameTurn").textContent = engine ? "The computer is thinking…" : "Getting the computer ready…";
    let scored;
    try {
      // A phone can stop the engine while the app is in the background, so try a second time.
      scored = await askEngine().catch(() => (mine === turn ? askEngine() : null));
    } catch {
      if (mine !== turn) return;
      $("gameTurn").textContent = "The computer can't move";
      message(navigator.onLine ? "Something went wrong. Your game is saved."
        : "The first game needs the internet, to download the computer player. Your game is saved.", "bad");
      $("retry").hidden = false;
      return;
    }
    await wait(MIN_THINK - (Date.now() - asked));
    if (mine === turn) play(chooseMove(scored, LEVELS[game.level]));
  }

  $("startGame").addEventListener("click", () => {
    const side = chosen("side");
    game = createGame({ level: Number(chosen("level")), side: side === "any" ? (Math.random() < 0.5 ? "w" : "b") : side });
    save();
    showGame();
  });
  $("newGame").addEventListener("click", () => showScreen("setup"));
  $("retry").addEventListener("click", () => { message(""); turn++; nextTurn(); });
  $("resign").addEventListener("click", () => $("confirmResign").showModal());
  $("resignNo").addEventListener("click", () => $("confirmResign").close());
  $("resignYes").addEventListener("click", () => {
    $("confirmResign").close();
    turn++;
    game.resign();
    save();
    nextTurn();
  });

  return {
    /** Carry on an unfinished game, or choose a level for a new one. */
    open() { if (this.unfinished) showGame(); else showScreen("setup"); },
    /** Stop anything in progress. The game itself is already saved. */
    leave() {
      turn++;
      for (const id of ["confirmResign", "promotion"]) $(id).close();
    },
    get unfinished() { return Boolean(game && !game.result); },
  };
}
