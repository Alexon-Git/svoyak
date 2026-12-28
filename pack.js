import { unzipSync, strFromU8 } from "fflate";
export async function parse(file, upload) {
  if(!/\.siq$/i.test(file.name)||!file.size)throw Error("Выберите непустой файл .siq");
  if(file.size>100000000)throw Error("Размер пакета превышает 100 МБ");
  let total = 0;
  let files; try { files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (f) => {
      if (!/^(content.xml|Images\/[^/]+)$/i.test(f.name)) return false;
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
  async function items(q, name) {
    const a = all(q, "param").find((n) => n.getAttribute("name") === name);
    let text = [],
      image;
    for (const i of a ? all(a, "item") : []) {
      const value = i.textContent.trim(),
        type = i.getAttribute("type") || "text";
      if (type === "text") {
        text.push(value);
        continue;
      }
      if (type !== "image" || image)
        throw Error("Поддерживается одна картинка на вопрос и ответ");
      if (!cache.has(value)) {
        const key = Object.keys(files).find(
          (k) =>
            decodeURIComponent(k) === "Images/" + value ||
            k === "Images/" + value,
        );
        if (!key) throw Error("Нет картинки " + value);
        const bitmap = await createImageBitmap(new Blob([files[key]]));
        const c = document.createElement("canvas"),
          scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
        c.width = bitmap.width * scale;
        c.height = bitmap.height * scale;
        c.getContext("2d").drawImage(bitmap, 0, 0, c.width, c.height);
        bitmap.close();
        cache.set(value, await upload(c.toDataURL("image/webp", 0.82)));
      }
      image = cache.get(value);
    }
    return [text.join("\n"), image];
  }
  let rounds = [];
  for (const r of all(doc, "round")) {
    const cells = [];
    for (const t of all(r, "theme"))
      for (const q of all(t, "question")) {
        const [prompt, image] = await items(q, "question"),
          [extra, picture] = await items(q, "answer");
        if (!prompt && !image && !all(q,"param").some(a=>a.getAttribute("name")==="question"))
          throw Error("Нужен пакет SIQ 5 с текстом или картинками");
        const right = all(q, "right")[0];
        cells.push({
          theme: t.getAttribute("name"),
          price: Number(q.getAttribute("price")),
          text: prompt || (image ? "" : "Пустая ячейка пакета. Ведущий может задать свой вопрос или пропустить ход."),
          image,
          picture,
          solution:
            extra ||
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
