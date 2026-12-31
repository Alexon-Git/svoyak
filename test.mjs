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

test("shared picture stays single across polls and reveal, including home mode", () => {
  const { g, run } = setup();
  const cell = g.rounds[0].cells[0];
  Object.assign(cell, { image: "lime", picture: "lime" });
  run("H", "pick", 0);
  for (let i = 0; i < 20; i++) {
    const { q } = display(g, "H");
    assert.equal(q.image, "lime");
    assert.equal(q.picture, undefined);
  }
  run("a", "buzz");
  assert.equal(display(g, "H").q.picture, undefined);
  run("H", "judge", true);
  assert.equal(display(g, "spectator").q.picture, undefined);
  assert.equal(display(g, "a").q.picture, "lime");
  g.online = true;
  assert.equal(display(g, "a").q.picture, undefined);
  cell.picture = "different";
  for (const id of ["H", "a", "spectator"]) {
    assert.equal(display(g, id).q.picture, "different");
    assert.equal(display(g, id).q.image, "lime");
  }
});

import { uploadParts, loadParts } from "./attachments.mjs";

test("multiple images stay ordered and answer media remains hidden until reveal", () => {
  const { g, run } = setup();
  const cell = g.rounds[0].cells[0];
  cell.promptBlocks = [{ type:"image", key:"one" }, { type:"image", key:"two" }];
  cell.answerBlocks = [{ type:"video", keys:["a","b"] }];
  run("H","pick",0);
  assert.deepEqual(display(g,"a").q.promptBlocks,cell.promptBlocks);
  assert.equal(display(g,"a").q.answerBlocks,undefined);
  assert.deepEqual(display(g,"H").q.answerBlocks,cell.answerBlocks);
  run("H","skip");
  assert.deepEqual(display(g,"a").q.answerBlocks,cell.answerBlocks);
});

test("6 MiB video round-trips in memory in bounded requests", async () => {
  const bytes = Buffer.alloc(6143543);
  for (let i=0;i<bytes.length;i++) bytes[i]=i%251;
  const store = new Map();
  const keys = await uploadParts(bytes, async (data, op) => {
    assert.equal(op,"part");
    assert.ok(data.length < 3*1024*1024);
    const id=String(store.size);
    store.set(id,{data});
    return id;
  });
  assert.equal(keys.length,4);
  const parts=await loadParts(keys, key=>store.get(key));
  assert.deepEqual(Buffer.concat(parts),bytes);
});

import { prepareSpecials } from "./specials.mjs";
test("secrets stay hidden until transfer and only the recipient can answer",()=>{
  const {g,run}=setup();
  Object.assign(g.rounds[0].cells[0],{secret:true,secretPrice:700});
  assert.equal(display(g,"H").event,null);
  run("H","pick",0);
  assert.equal(display(g,"H").q,null);
  run("H","chooser",0);
  assert.throws(()=>run("H","transfer",0));
  assert.throws(()=>run("a","transfer",1));
  run("H","transfer",1);
  assert.equal(display(g,"b").players[1].first,true);
  assert.equal(display(g,"b").q.solution,undefined);
  assert.throws(()=>run("a","buzz"));
  run("H","judge",false);
  assert.equal(g.stage,"reveal");
  assert.equal(g.players[1].score,-700);
});

test("author modifier accepts one host settlement and no buzz",()=>{
  const {g,run}=setup();
  g.rounds[0].cells[0].promptBlocks=[{type:"text",value:"[МОДИФИКАТОР]"}];
  prepareSpecials(g.rounds);
  run("H","pick",0);
  assert.equal(g.stage,"modifier");
  assert.throws(()=>run("a","buzz"));
  assert.throws(()=>run("a","apply",[500,-500]));
  assert.throws(()=>run("H","apply",[0.5,-1]));
  run("H","apply",[500,-500]);
  assert.throws(()=>run("H","apply",[500,-500]));
  assert.deepEqual(g.players.map(p=>p.score),[500,-500]);
});

test("two guaranteed specials per ordinary preset round, no changes to final",()=>{
  const rounds=[15,15,1].map((n,i)=>({final:i===2,cells:Array.from({length:n},()=>({price:100}))}));
  prepareSpecials(rounds);
  for(const r of rounds.slice(0,2)){
    assert.equal(r.cells.filter(c=>c.secret).length,1);
    assert.equal(r.cells.filter(c=>c.bonus).length,1);
    assert.ok(!r.cells.some(c=>c.secret&&c.bonus));
  }
  assert.deepEqual(rounds[2].cells,[{price:100}]);
});

test("bonus scores and hidden prompt",()=>{
  for(const bonus of ["double","safe"]){
    const {g,run}=setup();
    g.rounds[0].cells[0].bonus=bonus;
    run("H","pick",0);
    assert.equal(display(g,"a").q,null);
    run("H","bonus");run("a","buzz");run("H","judge",false);
    run("b","buzz");run("H","judge",true);
    assert.deepEqual(g.players.map(a=>a.score),bonus==="double"?[-200,200]:[0,100]);
  }
});

test("secret modifier opens only after transfer and keeps recipient",()=>{
  const {g,run}=setup();
  Object.assign(g.rounds[0].cells[0],{secret:true,modifier:true});
  run("H","pick",0);
  run("H","chooser",1);
  assert.equal(display(g,"a").q,null);
  run("H","transfer",0);
  assert.equal(g.stage,"modifier");
  assert.equal(display(g,"a").event.recipient,0);
  run("H","apply",[100,0]);
  assert.throws(()=>run("H","apply",[100,0]));
  assert.equal(g.players[0].score,100);
});
