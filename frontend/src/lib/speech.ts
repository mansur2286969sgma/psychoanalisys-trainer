// Голос для режима «Первая консультация»: распознавание и озвучка средствами браузера.
// Chrome и Edge распознают речь на своих серверах; Firefox не умеет — остаётся ввод текстом.
import type { Locale } from "./expert";

export const SPEECH_LANG: Record<Locale, string> = { ru: "ru-RU", en: "en-US", kk: "kk-KZ" };

type RecognitionEvent = { results: ArrayLike<ArrayLike<{ transcript: string }>> };
export type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  onaudiostart: (() => void) | null;
  start: (track?: MediaStreamTrack) => void;
  stop: () => void;
  abort: () => void;
};

export function createRecognition(locale: Locale): Recognition | null {
  if (typeof window === "undefined") return null;
  const scope = window as unknown as Record<string, (new () => Recognition) | undefined>;
  const Ctor = scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
  if (!Ctor) return null;
  const recognition = new Ctor();
  recognition.lang = SPEECH_LANG[locale];
  recognition.continuous = true;
  recognition.interimResults = true;
  return recognition;
}

/** Микрофон с подавлением шума и выравниванием громкости; null — браузер возьмёт микрофон сам. */
export async function openMicrophone(): Promise<MediaStreamTrack | null> {
  // На телефонах распознавание не принимает готовую дорожку, а занятый микрофон ему мешает.
  if (/Android|iPhone|iPad/i.test(navigator.userAgent)) return null;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    return stream.getAudioTracks()[0] ?? null;
  } catch { return null; }
}

export function recognizedText(event: RecognitionEvent): string {
  return Array.from(event.results, result => result[0]?.transcript ?? "").join(" ").replace(/\s+/g, " ").trim();
}

/** Понятное сообщение об ошибке микрофона; null — ошибку показывать не нужно. */
export function recognitionError(code: string): string | null {
  if (code === "aborted") return null;
  if (code === "not-allowed" || code === "service-not-allowed") return "Нет доступа к микрофону. Разрешите его в адресной строке браузера или напечатайте реплику.";
  if (code === "audio-capture") return "Микрофон не найден. Подключите его или напечатайте реплику.";
  if (code === "no-speech") return "Речь не слышна. Попробуйте ещё раз.";
  if (code === "language-not-supported") return "Браузер не распознаёт речь на этом языке. Напечатайте реплику или откройте сайт в Chrome.";
  return "Распознавание речи не сработало. Попробуйте ещё раз или напечатайте реплику.";
}

const FEMALE_VOICE = /irina|svetlana|milena|katya|dariya|zira|jenny|aria|samantha|aigul|female/i;
const MALE_VOICE = /pavel|dmitry|yuri|maxim|david|guy|mark|daulet|\bmale/i;

export function patientSex(gender: string): "female" | "male" | null {
  const value = gender.trim().toLowerCase();
  if (/^(ж|f|w|ә)/.test(value)) return "female";
  if (/^(м|m|ер)/.test(value)) return "male";
  return null;
}

type Voice = { name: string; lang: string };
/** Голос на языке интерфейса; подходящий по полу пациента, если такой установлен. */
export function pickVoice<T extends Voice>(voices: T[], locale: Locale, gender: string): T | null {
  const own = voices.filter(voice => voice.lang.toLowerCase().replace("_", "-").startsWith(locale));
  const sex = patientSex(gender);
  const pattern = sex === "female" ? FEMALE_VOICE : sex === "male" ? MALE_VOICE : null;
  const natural = (list: T[]) => list.find(voice => /natural|online/i.test(voice.name)) ?? list[0];
  return (pattern && natural(own.filter(voice => pattern.test(voice.name)))) ?? natural(own) ?? null;
}

/** Реплика без ремарок, по предложениям: Chrome обрывает длинную речь на середине. */
export function spokenSentences(reply: string): string[] {
  return reply
    .replace(/\([^)]*\)|\[[^\]]*\]|\*[^*]*\*/g, " ")
    .split(/(?<=[.!?…])\s+/)
    .map(part => part.trim())
    .filter(part => /\p{L}/u.test(part));
}

// Темп и высота голоса в трудные моменты.
const MANNER: Record<string, [rate: number, pitch: number]> = { silence: [0.8, 0.95], tears: [0.8, 1.1], anger: [1.1, 0.95], doubt: [0.9, 1] };

export type Speaker = { say: (text: string, mood?: string) => void; finished: () => Promise<unknown> };

/** Готовит голос пациента: предложения можно добавлять по мере поступления. null — голоса для языка нет. */
export function startSpeaking(locale: Locale, gender: string): Speaker | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const synthesis = window.speechSynthesis;
  const voice = pickVoice(synthesis.getVoices(), locale, gender);
  if (!voice) return null;
  synthesis.cancel();
  // Ссылки на фразы нужны до конца речи: иначе Chrome удаляет их и не сообщает об окончании.
  const queue: { utterance: SpeechSynthesisUtterance; ended: Promise<void> }[] = [];
  return {
    say(text, mood) {
      for (const sentence of spokenSentences(text)) {
        const utterance = new SpeechSynthesisUtterance(sentence);
        utterance.voice = voice;
        utterance.lang = voice.lang;
        [utterance.rate, utterance.pitch] = MANNER[mood ?? ""] ?? [0.95, 1];
        const ended = new Promise<void>(resolve => {
          utterance.onend = () => resolve();
          utterance.onerror = () => resolve();
        });
        queue.push({ utterance, ended });
        synthesis.speak(utterance);
      }
    },
    finished() {
      // Иногда браузер так и не сообщает, что речь закончилась: не ждём дольше разумного.
      const length = queue.reduce((sum, item) => sum + item.utterance.text.length, 0);
      const limit = new Promise(resolve => setTimeout(resolve, 4000 + length * 150));
      return Promise.race([Promise.all(queue.map(item => item.ended)), limit]);
    },
  };
}

export function stopSpeaking() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}

export function formatTime(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
