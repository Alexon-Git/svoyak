import test from "node:test";
import assert from "node:assert/strict";
import { move, display } from "./game.mjs";
function setup() {
  const g = {
    host: "H",
    players: [],
    turn: 0,
    index: 0,
    rounds: [
      { cells: [{ text: "Q", solution: "A", price: 100 }] },
      { final: true, cells: [{ text: "X" }, { text: "Y" }] },
    ],
    stage: "lobby",
  };
  const run = (id, op, x, turn = g.turn) => move(g, id, { op, x, turn });
  run("a", "join", "A");
  run("b", "join", "B");
  run("H", "start");
  return { run, g };
}
test("first buzz, privacy, penalty, retry, reveal", () => {
  const { run, g } = setup();
  assert.throws(() => run("a", "pick", 0));
  run("H", "pick", 0);
  assert.equal(display(g, "a").q.solution, undefined);
  const turn = g.turn;
  run("a", "buzz");
  assert.throws(() => run("b", "buzz", null, turn));
  run("H", "judge", false);
  assert.throws(() => run("a", "buzz"));
  run("b", "buzz");
  run("H", "judge", true);
  assert.deepEqual(
    g.players.map((p) => p.score),
    [-100, 100],
  );
  assert.equal(display(g, "b").q.solution, "A");
  run("H", "close");
  assert.throws(() => run("H", "pick", 0));
});
test("final bets and answers remain secret until review", () => {
  const { run, g } = setup();
  g.players[0].score = 500;
  run("H", "next");
  run("H", "pick", 0);
  assert.equal(display(g, "a").q.text, undefined);
  assert.throws(() => run("a", "bet", 600));
  run("a", "bet", 300);
  run("b", "bet", 0);
  run("a", "answer", "XX");
  assert.equal(display(g, "b").players[0].answer, undefined);
  run("b", "answer", "YY");
  run("H", "grade", [0, true]);
  assert.throws(() => run("H", "grade", [0, true]));
  run("H", "grade", [1, false]);
  assert.equal(g.stage, "end");
  assert.equal(g.players[0].score, 800);
});
