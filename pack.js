import { uploadParts } from "./attachments.mjs";
import { unzipSync, strFromU8 } from "fflate";
export async function parse(file, upload) {
  if(!/\.siq$/i.test(file.name)||!file.size)throw Error("Выберите непустой файл .siq");
  if(file.size>100000000)throw Error("Размер пакета превышает 100 МБ");
  let total = 0;
  let files; try { files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (f) => {
      if (!/^(content\.xml|(?:Images|Audio|Video)\/[^/]+)$/i.test(f.name)) return false;
      total += f.originalSize;
      if (total > 100000000) throw Error("Слишком большой пакет");
      return true;
    },
  });
  } catch(e){throw Error(total>100000000?"Слишком большой пакет":"Не удалось открыть архив .siq. Проверьте файл.")}
  if (!files["content.xml"]) throw Error("Нет content.xml");
  const doc = new DOMParser().parseFromString(
    strFromU8(files["content.xml"]),
    "application/xml",
  );
  const all = (n, t) => Array.from(n.getElementsByTagNameNS("*", t));
  if(all(doc,"parsererror").length||!all(doc,"round").length)throw Error("Не удалось прочитать раунды пакета");
  const cache = new Map();
  const paths = new Map();
  for (const key of Object.keys(files)) {
    let path = key;
    try { path = decodeURIComponent(key); } catch {}
    paths.set(path.normalize(), key);
    paths.set(key.normalize(), key);
  }
  async function items(q, name) {
    const a = all(q, "param").find((n) => n.getAttribute("name") === name);
    const blocks = [];
    for (const i of a ? all(a, "item") : []) {
      const value = i.textContent.trim();
      const type = i.getAttribute("type") || "text";
      if (!value) continue;
      if (type === "text") {
        blocks.push({type, value});
        continue;
      }
      const folder = {image:"Images", audio:"Audio", video:"Video"}[type];
      const key = paths.get((folder + "/" + value).normalize());
      if (!key || !files[key].length) throw Error("Нет вложения: " + value);
      if (!cache.has(key)) {
        if (type !== "image") {
          const keys = await uploadParts(files[key], upload);
          cache.set(key, {type, keys});
        } else {
        const bitmap = await createImageBitmap(new Blob([files[key]]));
        const c = document.createElement("canvas"),
          scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
        c.width = bitmap.width * scale;
        c.height = bitmap.height * scale;
        c.getContext("2d").drawImage(bitmap, 0, 0, c.width, c.height);
        bitmap.close();
        cache.set(key, {type, key: await upload(c.toDataURL("image/webp", 0.82), "media")});
        }
      }
      const block = cache.get(key);
      if (!blocks.includes(block)) blocks.push(block);
    }
    return blocks;
  }
  let rounds = [];
  for (const r of all(doc, "round")) {
    const cells = [];
    for (const t of all(r, "theme"))
      for (const q of all(t, "question")) {
        const promptBlocks = await items(q, "question");
        const answerBlocks = await items(q, "answer");
        if (!promptBlocks.length && !all(q,"param").some(a=>a.getAttribute("name")==="question"))
          throw Error("Нужен пакет SIQ 5");
        const right = all(q, "right")[0];
        const specialType = q.getAttribute("type") || undefined;
        const priceParam = all(q,"param").find(p=>p.getAttribute("name")==="price");
        const priceSet = priceParam && all(priceParam,"numberSet")[0];
        cells.push({
          specialType,
          secret: specialType === "secret",
          secretPrice: priceSet ? Number(priceSet.getAttribute("minimum")) : undefined,
          theme: t.getAttribute("name"),
          price: Number(q.getAttribute("price")),
          text: promptBlocks.length ? "" : "Пустая ячейка пакета. Ведущий может задать свой вопрос или пропустить ход.",
          promptBlocks,
          answerBlocks,
          solution:
            (right &&
              all(right, "answer")
                .map((a) => a.textContent)
                .join(" / ")) ||
            "На усмотрение ведущего",
        });
      }
    rounds.push({
      cells,
      name: r.getAttribute("name"),
      final: r.getAttribute("type") === "final",
    });
  }
  return rounds;
}
export const demo = [
  "Разминка",
  "Спринт",
  "На скорость",
  "Почти финал",
  "Финал",
].map((name, i) => ({
  name,
  final: i === 4,
  cells: [
    ["География", "Какой океан самый большой?", "Тихий"],
    ["Кино", "Как зовут режиссёра «Начала»?", "Кристофер Нолан"],
    ["Космос", "Какая планета ближе всего к Солнцу?", "Меркурий"],
    ["Числа", "Сколько граней у куба?", "6"],
    ["Животные", "Сколько сердец у осьминога?", "3"],
  ].map(([theme, text, solution], j) => ({
    theme,
    text,
    solution,
    price: i === 4 ? 0 : (j + 1) * (i + 1) * 100,
  })),
}));
