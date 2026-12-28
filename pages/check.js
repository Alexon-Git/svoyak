import { useState } from "react";

export default function CheckConnection() {
  const [status, setStatus] = useState("");
  async function check() {
    setStatus("Проверяем…");
    try {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
      if (!url || !key) return setStatus("Не настроены параметры Supabase");
      const response = await fetch(
        url + "/rest/v1/todos?select=title&title=eq.Svoyak%20connection%20OK&limit=1",
        { headers: { apikey: key }, cache: "no-store" },
      );
      if (!response.ok) return setStatus("Ошибка HTTP " + response.status);
      const [row] = await response.json();
      setStatus(row?.title === "Svoyak connection OK" ? "Тестовая строка прочитана" : "Строка недоступна");
    } catch {
      setStatus("Нет соединения с Supabase");
    }
  }
  return <main><h1>Проверка Supabase</h1>
    <button className="lime" onClick={check}>Проверить чтение</button>
    <p role="status">{status}</p><a href="/">К игре</a>
  </main>;
}
