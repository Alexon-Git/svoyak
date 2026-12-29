import postgres from "postgres";
import { randomInt, randomUUID } from "node:crypto";
import { move, display } from "../../game.mjs";
const sql = process.env.DATABASE_URL
  ? (globalThis.svoyakDB ??= postgres(process.env.DATABASE_URL, {
      prepare: false,
      max: 3,
      idle_timeout: 15,
    }))
  : null;
const mem = (globalThis.svoyakRooms ??= new Map());
export const config = { api: { bodyParser: { sizeLimit: "3mb" } } };
export default async function api(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (
    req.method !== "POST" ||
    !req.headers["content-type"]?.startsWith("application/json")
  )
    return res.status(405).end();
  const { op, id, code, x: input, online } = req.body || {};
  let x = input;
  try {
    if (!sql && process.env.VERCEL)
      throw Error("Для Vercel настрой DATABASE_URL");
    if (!/^[a-f0-9]{32}$/.test(id || "")) throw Error("Нет ключа");
    const put = async (k, v) => {
      if (sql)
        await sql`insert into svoyak_data(k,v) values(${k},${sql.json(v)})`;
      else mem.set(k, { v, expires: Date.now() + 86400000 });
    };
    const get = async (k) =>
      sql
        ? (
            await sql`select v from svoyak_data where k=${k} and expires>now()`
          )[0]?.v
        : mem.get(k)?.expires > Date.now()
          ? mem.get(k).v
          : null;
    if (op === "part") {
      if (typeof x !== "string" || !x || x.length > 2097152 || !/^[A-Za-z0-9+/]+={0,2}$/.test(x))
        throw Error("Ошибка загрузки вложения");
      const key = randomUUID();
      await put(key, {data: x});
      return res.json({key});
    }
    if (op === "media") {
      if (!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(x))
        throw Error("Ошибка изображения");
      const key = randomUUID();
      await put(key, { src: x });
      return res.json({ key });
    }
    if (op === "image" && /^[a-f0-9-]{36}$/.test(x))
      return res.json((await get(x)) || {});
    if (op === "preset" || op === "create") {
      if (op === "preset") {
        const preset = await get("preset:katya");
        if (!preset?.rounds) throw Error("Выпуск пока не загружен. Выбери Katya.siq вручную.");
        x = structuredClone(preset.rounds);
      }
      if (
        !Array.isArray(x) ||
        !x.length ||
        x.some(
          (r) =>
            !Array.isArray(r.cells) ||
            !r.cells.length ||
            r.cells.some((c) => !Number.isSafeInteger(c.price) || c.price < 0),
        )
      )
        throw Error("Некорректный пакет");
      if (sql) await sql`delete from svoyak_data where expires<now()`;
      let k;
      do {
        k = String(randomInt(100000, 1000000));
      } while (await get(k));
      await put(k, {
        host: id,
        roomName: op === "preset" ? "Выбор Кати" : String(req.body.roomName || "Свояк").slice(0,160),
        players: [],
        turn: 0,
        rounds: x,
        index: 0,
        stage: "lobby",
        online: !!online,
      });
      return res.json({ code: k });
    }
    if (!/^\d{6}$/.test(code)) throw Error("Нужно 6 цифр");
    const run = (g) => {
      if (!g) throw Error("Комната не найдена");
      move(g, id, req.body);
      return display(g, req.body.tv ? "spectator" : id);
    };
    if (sql && op !== "read")
      return res.json(
        await sql.begin(async (t) => {
          const [row] =
            await t`select v from svoyak_data where k=${code} and expires>now() for update`;
          const result = run(row?.v);
          await t`update svoyak_data set v=${t.json(row.v)} where k=${code}`;
          return result;
        }),
      );
    res.json(run(await get(code)));
  } catch (e) {
    res.status(400).json({ error: e.code ? "Ошибка хранилища" : e.message });
  }
}
