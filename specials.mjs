export function isModifier(cell) {
  return [cell.text, ...(cell.promptBlocks || []).filter(b=>b.type==="text").map(b=>b.value)]
    .some(t=>typeof t==="string" && /модификатор/i.test(t));
}

// Do this once, on the server, before the first pick. Never expose the layout.
export function prepareSpecials(rounds, random = Math.random) {
  for (const r of rounds) {
    if (r.final) continue;
    for (const c of r.cells) {
      if (isModifier(c)) c.modifier = true;
    }
  }
  if (rounds.some(r=>!r.final && r.cells.some(c=>c.secret || c.modifier))) return;
  for (const r of rounds) {
    if (r.final || r.cells.length < 5) continue;
    const pool = r.cells.filter(c=>!c.used && !c.specialType && c.price>0);
    if (pool.length < 2) continue;
    const draw = () => pool.splice(Math.floor(random()*pool.length),1)[0];
    draw().secret = true;
    draw().bonus = random()<0.5 ? "double" : "safe";
  }
}

export function priceFor(c) {
  const secretPrice = c.secret && Number.isSafeInteger(c.secretPrice) && c.secretPrice>0
    ? c.secretPrice : c.price;
  return c.bonus==="double" ? secretPrice*2 : secretPrice;
}
