import { loadParts } from "../attachments.mjs";
import { useEffect, useState, useRef } from "react";
import QR from "qrcode-terminal/vendor/QRCode";
import { parse } from "../pack";
import Head from "next/head";
function key() {
  if (!localStorage.svoyak)
    localStorage.svoyak = Array.from(
      crypto.getRandomValues(new Uint8Array(16)),
      (b) => b.toString(16).padStart(2, "0"),
    ).join("");
  return localStorage.svoyak;
}
async function call(data) {
  const res = await fetch("/api/game", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...data, id: key() }),
  });
  const v = await res.json();
  if (v.error) throw Error(v.error);
  return v;
}
function Picture({ k }) {
  const [src, set] = useState();
  useEffect(() => {
    if (k) call({ op: "image", x: k }).then((a) => set(a.src));
  }, [k]);
  return src ? (
    <img
      style={{ maxWidth: "100%", maxHeight: "43vh" }}
      src={src}
      alt="Иллюстрация"
    />
  ) : null;
}
function Clip({type, ids}) {
  const [src, set] = useState("");
  useEffect(() => {
    let active = true;
    let url;
    loadParts(ids.split(","), x => call({op:"image", x})).then(parts => {
      if (!active) return;
      url = URL.createObjectURL(new Blob(parts, {type: type === "audio" ? "audio/mpeg" : "video/mp4"}));
      set(url);
    }).catch(() => { if (active) set(null); });
    return () => {active = false; if (url) URL.revokeObjectURL(url);};
  }, [type, ids]);
  if (src === null) return <p>Не удалось открыть вложение</p>;
  if (!src) return <p>Загрузка…</p>;
  const Tag = type === "audio" ? "audio" : "video";
  return <Tag controls playsInline src={src} onError={() => set(null)}
    style={{maxWidth:"100%",maxHeight:"45vh",display:"block",margin:"12px auto"}}/>;
}

function Blocks({items, exclude = []}) {
  if (!Array.isArray(items)) return null;
  return items.map((item, index) => {
    if (item.type === "text") return <h2 key={index}>{item.value}</h2>;
    if (item.type === "image") {
      if (exclude.some(b => b.key === item.key)) return null;
      return <div key={index + ":" + item.key}><Picture k={item.key}/></div>;
    }
    if (["audio","video"].includes(item.type) && Array.isArray(item.keys)) {
      const ids = item.keys.join(",");
      if (exclude.some(b => b.keys?.join(",") === ids)) return null;
      return <Clip key={index + ":" + ids} type={item.type} ids={ids}/>;
    }
    return null;
  });
}
function EventPanel({g, host, act}) {
  const {event:e,stage:s,players} = g;
  if (!e) return null;
  const choose = s==="choose", transfer=s==="transfer";
  const label = e.secret && (choose || transfer) ? "Вопрос с секретом" :
    e.modifier ? "Модификатор" : e.secret ? "Вопрос с секретом" :
    e.bonus==="safe" ? "Без штрафа" : "Двойная цена";
  return <div className="game-event">
    <strong>{label}</strong>
    {(choose || transfer) && <>
      <p>{choose ? "Кто выбрал ячейку?" :
        players.length===1 ? "В игре один участник. Вопрос остаётся у него." :
        players[e.chooser].name + " передаёт вопрос. Кто отвечает?"}</p>
      {host ? players.map((a,i)=>
        (choose || players.length===1 || e.chooser!==i) &&
        <button key={i} className="lime" onClick={()=>act(choose?"chooser":"transfer",i)}>{a.name}</button>
      ) : <small>Ведущий отмечает выбор</small>}
    </>}
    {e.recipient!=null && <p>Получатель — {players[e.recipient].name}</p>}
    {e.bonus && <p>{e.bonus==="safe" ? "За ошибку баллы не снимаются" : "Удвоены и награда, и штраф"} · {e.price} баллов</p>}
    {host && s==="bonus" && <button className="lime" onClick={()=>act("bonus")}>Открыть вопрос</button>}
    {e.changes && <p>{players.map((p,i)=>p.name+" "+(e.changes[i]>0?"+":"")+e.changes[i]).join(" · ")}</p>}
  </div>;
}

function AdjustScores({players, act}) {
  const [values,setValues]=useState(()=>players.map(()=>""));
  return <div className="adjust">
    <p>Изменение баллов для каждого игрока. Оставь пустым, если счёт не меняется.</p>
    {players.map((p,i)=><label key={i}>
      <span>{p.name} · {p.score}</span>
      <input type="number" step="1" placeholder="±0" value={values[i]}
        onChange={ev=>setValues(values.map((v,j)=>j===i?ev.target.value:v))}/>
      <strong>→ {p.score+Number(values[i])}</strong>
    </label>)}
    <button className="lime" onClick={()=>act("apply",values.map(Number))}>
      {values.some(Number)?"Применить изменения":"Завершить без изменения счёта"}
    </button>
  </div>;
}

function Invite({ url }) {
  const qr = new QR(-1, 1);
  qr.addData(url);
  qr.make();
  return (
    <div>
      <svg
        width="174"
        viewBox={[-4, -4, qr.moduleCount + 8, qr.moduleCount + 8].join(" ")}
        style={{ background: "white", borderRadius: 10 }}
      >
        {qr.modules.map((row, y) =>
          row.map(
            (v, x) =>
              v && (
                <rect
                  key={y + "-" + x}
                  x={x}
                  y={y}
                  width="1.05"
                  height="1.05"
                />
              ),
          ),
        )}
      </svg>
      <p>
        <a href={url}>{url}</a>
      </p>
    </div>
  );
}
export default function Game() {
  const [g, set] = useState(),
    [code, C] = useState(""),
    [tv, T] = useState(false),
    [err, E] = useState(""),
    [busy, B] = useState(""),
    [name, N] = useState(""),
    [input, I] = useState("");
  const lock = useRef(false), picker = useRef(null);
  useEffect(() => {
    const params = new URLSearchParams(location.search),
      room = params.get("room");
    if (!room) return;
    C(room);
    T(params.has("tv"));
    let stop = false,
      t;
    async function poll() {
      try {
        const a = await call({ code: room, op: "read", tv: params.has("tv") });
        if (!stop) set((old) => (old && old.turn > a.turn ? old : a));
      } catch (e) {
        E(e.message);
      }
      if (!stop) t = setTimeout(poll, 850);
    }
    poll();
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, []);
  async function act(op, x) {
    if (lock.current) return;
    lock.current = true;
    E("");
    try {
      if (op === "preset") {
        B("Открываем выпуск…");
        const created = await call({ op, online: true });
        location.assign("/?room=" + created.code);
        return;
      }
      if (op === "create") {
        const file = x;
        if (!file) return;
        B("Читаем пакет…");
        let count = 0;
        const rounds = await parse(file, async (src, op) => {
          B("Загружаем вложения · " + ++count);
          return (await call({ op, x: src })).key;
        });
        B("Создаём комнату…");
        const created = await call({ op, x: rounds, online: true, roomName: file.name });
        location.assign("/?room="+created.code);
        return;
      }
      const a = await call({ code, op, x, turn: g?.turn });
      set(a);
      I("");
    } catch (e) {
      E(e.message);
    } finally {
      lock.current = false;
      B("");
    }
  }
  const s = g?.stage,
    q = g?.q,
    me = g?.players.find((a) => a.me),
    first = g?.players.find((a) => a.first),
    host = g?.host && !tv,
    player = me && !tv,
    showPrompt = !player || g.online || s === "answer",
    room = g && location.origin + "/?room=" + code;
  const btn = (title, op, x, cl = "") => (
    <button className={cl} onClick={() => act(op, x)}>
      {title}
    </button>
  );
  const scores = g && (
    <div className="scores">
      {[...g.players]
        .sort((a, b) => (s === "end" ? b.score - a.score : 0))
        .map((a, i) => (
          <div key={a.name} className={a.first ? "lit" : ""}>
            <small>
              {s === "end"
                ? a.score === Math.max(...g.players.map((p) => p.score))
                  ? "★ "
                  : ""
                : ""}
              {a.name}
              {a.ready ? " ✓" : ""}
            </small>
            <strong>{a.score}</strong>
          </div>
        ))}
    </div>
  );
  return (
    <main>
      <Head>
        <title>Свояк · Игра для компании</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <header>
        <a href="/" className="logo">
          СВОЯК<i>.</i>
        </a>
        {g && (
          <>
            <b>{g.title}</b>
            <small>● {code}</small>
          </>
        )}
      </header>
      {err && (
        <p role="alert" onClick={() => E("")}>
          {err} ×
        </p>
      )}
      {!g ? (
        <section>
          <h1>
            Кто быстрее<span>?</span>
          </h1>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              location.href = "/?room=" + code;
            }}
          >
            <input
              required
              pattern="[0-9]{6}"
              inputMode="numeric"
              placeholder="Код комнаты"
              value={code}
              onChange={(e) => C(e.target.value)}
            />
            <button className="lime">Войти</button>
          </form>
          <hr />
          <h2>Провести игру</h2>
          <div className="preset">
            <b>ВЫБОР КАТИ</b>
            <h2>Два раунда и финал</h2>
            <p>Игрушки · Вывески · Фильм по мему<br/>Мужчины не поймут · Анаграммы · Шлакоблокунь</p>
            <p>Финал «На удачу» · 31 вопрос</p>
            <button type="button" disabled={!!busy} className="lime launch-game" onClick={()=>act("preset")}>Играть в готовую игру</button>
          </div>
          <div role="status">{busy}</div>
          <input hidden ref={picker} type="file" accept=".siq" onChange={e=>{
            const chosen=e.target.files?.[0];
            e.target.value="";
            if(chosen) act("create",chosen);
          }}/>
          <div className="upload-game">
            <button type="button" className="lime launch-game" disabled={!!busy}
              onClick={() => picker.current.click()}>
              ↑ Загрузить .siq и создать игру
            </button>
          </div>
          <p><small>После выбора файла откроется лобби с QR-кодом</small></p>
          <div className="pack-links">
            <a className="pack-download" href="https://drive.google.com/drive/folders/12AivNoPO6dzSsCkA-OUcX7-NULYQQrw8"
              target="_blank" rel="noopener noreferrer" title="Открыть папку на Google Диске">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>
              </svg>
              Скачать .siq с Google Диска
            </a>
            <small>Новые выпуски — <a href="https://boosty.to/etokoval"
              target="_blank" rel="noopener noreferrer">на Boosty Димы Коваля ↗</a></small>
          </div>
        </section>
      ) : !host && !tv && !me ? (
        <section>
          <h1>Присоединиться</h1>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              act("join", name);
            }}
          >
            <input
              placeholder="Твоё имя"
              required
              maxLength={22}
              value={name}
              onChange={(e) => N(e.target.value)}
            />
            <button className="lime">Войти</button>
          </form>
        </section>
      ) : (
        <>
          {host && (
            <p>
              <a href={room + "&tv"} target="_blank" rel="noreferrer">
                Открыть табло ↗
              </a>
            </p>
          )}
          {s === "lobby" ? (
            <section>
              {player ? (
                <h2>Ждём начала игры</h2>
              ) : (
                <>
                  {host&&g.pack&&<p>{g.pack.name}<br/><small>Раундов · {g.pack.rounds}　Вопросов · {g.pack.total}</small></p>}
                  <h1>{code}</h1>
                  <Invite url={room} />
                  {host && btn("Начать игру", "start", null, "lime")}
                </>
              )}
            </section>
          ) : s === "end" ? (
            <section>
              <h1>Итоги игры</h1>
              <h2>
                {g.players
                  .filter(
                    (a) =>
                      a.score === Math.max(...g.players.map((b) => b.score)),
                  )
                  .map((a) => a.name)
                  .join(" · ")}
              </h2>
            </section>
          ) : s === "board" || s === "cut" ? (
            player && !g.online ? (
              <section>
                <button disabled className="buzz">
                  Ожидание
                </button>
                <p>{s === "cut" ? "Убираем темы" : "Выбираем вопрос"}</p>
              </section>
            ) : (
              <>
                {s === "cut" && <h2>Убираем темы до последней</h2>}
                {Array.from(new Set(g.cells.map((c) => c.theme))).map((t) => (
                  <div className="row" key={t}>
                    <label>{t}</label>
                    {g.cells.map(
                      (c, i) =>
                        c.theme === t && (
                          <button
                            key={i}
                            className={
                              c.used ? "used" : c.price === 1000 ? "gold" : ""
                            }
                            disabled={!host || c.used}
                            onClick={() => act("pick", i)}
                          >
                            {c.used ? "·" : c.price || "×"}
                          </button>
                        ),
                    )}
                  </div>
                ))}
                {host && s === "board" && (
                  <p>
                    {g.more ? btn("Дальше →", "next") : btn("Итоги", "end")}
                  </p>
                )}
              </>
            )
          ) : (
            <section>
              <EventPanel g={g} host={host} act={act} />
              {q && <b>{q.theme} {g.event?.modifier ? "" : q.price || ""}</b>}
              {showPrompt && q?.text && (
                <h2>{q.text}</h2>
              )}
              {showPrompt && <Blocks items={q?.promptBlocks} />}
              {showPrompt && q?.image && (
                <Picture key={"prompt:" + q.image} k={q.image} />
              )}
              {s === "bet" || s === "answer" ? (
                <>
                  <h2>{s === "bet" ? "Ставки" : "Запишите ответ"}</h2>
                  {player &&
                    (me.ready ? (
                      "Принято"
                    ) : (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          act(s, s === "bet" ? Number(input) : input);
                        }}
                      >
                        <input
                          key={s}
                          required
                          type={s === "bet" ? "number" : "text"}
                          min={0}
                          max={Math.max(0, me.score)}
                          placeholder={
                            s === "bet"
                              ? "До " + Math.max(0, me.score)
                              : "Ответ"
                          }
                          value={input}
                          onChange={(e) => I(e.target.value)}
                        />
                        <button>Готово</button>
                      </form>
                    ))}
                  {host && btn("Закрыть приём", "force")}
                </>
              ) : null}
              {player && !g.event?.secret && ["open", "judge"].includes(s) && (
                <div>
                  <button
                    className={
                      "buzz " + (me.first ? "lime" : first ? "orange" : "")
                    }
                    disabled={!!first || me.blocked}
                    onClick={() => act("buzz")}
                  >
                    {me.first
                      ? "Ты первый!"
                      : me.blocked
                        ? "Блокировка"
                        : first
                          ? "Занято"
                          : "Ответить"}
                  </button>
                </div>
              )}
              {first && <h2>Отвечает {first.name}</h2>}
              {s === "open" && !player && <p>Можно отвечать</p>}
              <Blocks items={q?.answerBlocks} exclude={showPrompt ? q?.promptBlocks : []} />
              {q?.solution && !q.answerBlocks?.some(b => b.value === q.solution) && (
                <p>
                  <span>{q.solution}</span>
                </p>
              )}
              {q?.picture && (!showPrompt || q.picture !== q.image) && (
                <Picture key={"answer:" + q.picture} k={q.picture} />
              )}
              {host && s==="modifier" && <AdjustScores players={g.players} act={act}/>}
              {host && first && (
                <>
                  {btn("Верно", "judge", true, "lime")}
                  {btn(g.event?.bonus==="safe" ? "Неверно · 0" : "Неверно", "judge", false, "red")}
                </>
              )}
              {host && s === "open" && btn("Показать ответ", "skip")}
              {host && s === "reveal" && btn("К табло", "close", null, "lime")}
              {s === "review" &&
                g.players.map((a, i) => (
                  <p key={a.name}>
                    {a.name} · {a.bet} · {a.answer}{" "}
                    {host && !a.graded && (
                      <>
                        {btn("✓", "grade", [i, true], "lime")}
                        {btn("×", "grade", [i, false], "red")}
                      </>
                    )}
                  </p>
                ))}
            </section>
          )}
          {player && s !== "end" ? (
            <h2>
              {me.name} · <span>{me.score}</span>
            </h2>
          ) : (
            scores
          )}
        </>
      )}
    </main>
  );
}
