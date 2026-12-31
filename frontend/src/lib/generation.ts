import type { GenerationMode } from "@/lib/api";

const NOTES = {
  local: "Локальная модель · кейсы по Фрейду на русском",
  external: "Генерация через подключённую модель",
  templates: "Шаблонная генерация без API-ключа. Тема задаёт заголовок; сюжет выбирается по концепции.",
  unavailable: "Сервер не отвечает. Повторите через минуту.",
};

/** Пояснение, чем сейчас создаются кейсы; пустой режим — ещё проверяем. */
export const generationNote = (mode: GenerationMode | "unavailable" | "") => mode ? NOTES[mode] : "Проверяем режим генерации…";
