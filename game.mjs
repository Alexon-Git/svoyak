import { prepareSpecials, priceFor } from "./specials.mjs";
function check(ok, msg = "Действие недоступно") {
  if (!ok) throw Error(msg);
}
export function move(g, id, { op, x, turn }) {
  const host = g.host === id,
    p = g.players.find((a) => a.id === id),
    r = g.rounds[g.index],
    s = g.stage;
  if (op === "read") return;
  if (op === "join") {
    if (p) return;
    const name = String(x || "")
      .trim()
      .slice(0, 22);
    check(
      s === "lobby" &&
        !host &&
        name &&
        g.players.length < 10 &&
        !g.players.some((a) => a.name === name),
      "Проверь имя и доступность комнаты",
    );
    g.players.push({ name, id, score: 0 });
    return;
  }
  check(turn === g.turn, "Экран уже изменился");
  if (op === "buzz") {
    check(p && s === "open" && !g.blocked.includes(id), "Кнопка закрыта");
    g.first = id;
    g.stage = "judge";
  } else if (op === "bet" || op === "answer") {
    check(p && s === op && !(op in p));
    if (op === "bet")
      check(
        Number.isInteger(x) && x >= 0 && x <= Math.max(0, p.score),
        "Проверь ставку",
      );
    else check(typeof x === "string" && x.trim() && x.length <= 200);
    p[op] = x;
    if (!g.players.every((a) => op in a)) return;
    g.stage = op === "bet" ? "answer" : "review";
  } else {
    check(host);
    switch (op) {
      case "start":
        check(s === "lobby" && g.players.length);
        prepareSpecials(g.rounds);
        g.stage = "board";
        break;
      case "next":
        check(s === "board" && g.index + 1 < g.rounds.length);
        g.index++;
        g.stage = g.rounds[g.index].final ? "cut" : "board";
        break;
      case "pick": {
        check(
          ["board", "cut"].includes(s) &&
            Number.isInteger(x) &&
            r.cells[x] &&
            !r.cells[x].used,
        );
        r.cells[x].used = true;
        g.current = x;
        g.blocked = [];
        g.first = null;
        g.chooser = null;
        g.recipient = null;
        g.changes = null;
        if (s === "cut") {
          const left = r.cells.findIndex((a) => !a.used);
          if (r.cells.filter((a) => !a.used).length > 1) break;
          if (left >= 0) g.current = left;
          g.stage = "bet";
        } else {
          const c = r.cells[x];
          g.stage = c.secret ? "choose" : c.modifier ? "modifier" : c.bonus ? "bonus" : "open";
        }
        break;
      }
      case "chooser":
        check(s==="choose" && Number.isInteger(x) && g.players[x]);
        g.chooser=x;
        g.stage="transfer";
        break;
      case "transfer":
        check(s==="transfer" && Number.isInteger(x) && g.players[x]);
        check(x!==g.chooser || g.players.length===1, "Передай вопрос другому игроку");
        g.recipient=x;
        if (r.cells[g.current].modifier) g.stage="modifier";
        else {
          g.first=g.players[x].id;
          g.stage="judge";
        }
        break;
      case "bonus":
        check(s==="bonus");
        g.stage="open";
        break;
      case "apply":
        check(s==="modifier" && Array.isArray(x) && x.length===g.players.length);
        check(x.every((v,i)=>Number.isSafeInteger(v) && Math.abs(v)<=1000000 &&
          Number.isSafeInteger(g.players[i].score+v)), "Укажи целые изменения баллов");
        g.changes=x;
        g.players.forEach((a,i)=>{a.score+=x[i]});
        g.stage="reveal";
        break;
      case "judge": {
        check(s === "judge" && typeof x === "boolean");
        const cell = r.cells[g.current];
        const delta = x ? priceFor(cell) : cell.bonus==="safe" ? 0 : -priceFor(cell);
        g.players.find((a) => a.id === g.first).score += delta;
        g.blocked.push(g.first);
        g.first = null;
        g.stage =
          cell.secret || x || g.blocked.length === g.players.length ? "reveal" : "open";
        break;
      }
      case "skip":
        check(["open", "judge"].includes(s));
        g.first = null;
        g.stage = "reveal";
        break;
      case "close":
        check(s === "reveal");
        g.stage = "board";
        break;
      case "force":
        check(s === "bet" || s === "answer");
        for (const a of g.players) a[s] ??= s === "bet" ? 0 : "—";
        g.stage = s === "bet" ? "answer" : "review";
        break;
      case "grade": {
        check(s === "review" && Array.isArray(x) && typeof x[1] === "boolean");
        const a = g.players[x[0]];
        check(a && !a.graded);
        a.score += x[1] ? a.bet : -a.bet;
        a.graded = true;
        if (g.players.every((b) => b.graded)) g.stage = "end";
        break;
      }
      case "end":
        check(s === "board");
        g.stage = "end";
        break;
      default:
        check(false);
    }
  }
  g.turn++;
}
export function display(g, id) {
  const host = g.host === id,
    r = g.rounds[g.index],
    s = g.stage,
    show = ["review", "end"].includes(s);
  const q = r.cells[g.current],
    visible = ["open", "judge", "answer", "review", "reveal"].includes(s);
  const specialStage = ["choose","transfer","modifier","bonus"].includes(s);
  const event = (specialStage || visible) && q && (q.modifier || q.secret || q.bonus)
    ? { secret: !!q.secret, modifier: !!q.modifier, bonus:q.bonus,
        chooser:g.chooser, recipient:g.recipient, changes:g.changes,
        price:priceFor(q) }
    : null;
  // Home players may see only the answer, so keep its image in that case.
  const showsPrompt = host || !g.players.some(a => a.id === id) || g.online || s === "answer";
  const picture = showsPrompt && q?.picture === q?.image ? undefined : q?.picture;
  return {
    host,
    pack:host&&s==="lobby"?{name:g.roomName,rounds:g.rounds.length,total:g.rounds.reduce((n,r)=>n+r.cells.length,0)}:undefined,
    stage: s,
    event,
    turn: g.turn,
    index: g.index,
    more: g.index + 1 < g.rounds.length,
    title: r.name,
    online: g.online,
    cells: r.cells.map(({ theme, price, used }) => ({ theme, price, used })),
    q: visible || s==="modifier"
      ? {
          theme: q.theme,
          price: priceFor(q),
          text: q.text,
          image: q.image,
          promptBlocks: q.promptBlocks,
          ...(host || show || s === "reveal" || s === "modifier"
            ? { solution: q.solution, picture, answerBlocks: q.answerBlocks }
            : {}),
        }
      : s === "bet"
        ? { theme: q.theme }
        : null,
    players: g.players.map((a) => ({
      name: a.name,
      me: a.id === id,
      score: a.score,
      first: a.id === g.first,
      blocked: g.blocked?.includes(a.id),
      ready: s in a,
      graded: a.graded,
      ...(show || id === a.id ? { bet: a.bet, answer: a.answer } : {}),
    })),
  };
}
