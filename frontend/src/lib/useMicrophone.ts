"use client";

import { useEffect, useRef, useState } from "react";
import type { Locale } from "@/lib/expert";
import { openMicrophone, type Microphone } from "@/lib/microphone";
import { createRecognition, recognizedText, type Recognition } from "@/lib/speech";

const PAUSE_MS = 1800; // такая пауза означает, что фраза закончена
const HINT_MS = 5000; // столько говорят впустую, прежде чем подсказать, в чём дело
const AUDIBLE = 0.6; // с этой громкости звук уже похож на речь

/** Слушает одну фразу за раз. Сам микрофон открыт до `close`, чтобы не терять первые слова. */
export function useMicrophone(locale: Locale) {
  const [state, setState] = useState<"off" | "opening" | "listening">("off");
  const [heard, setHeard] = useState("");
  const [hint, setHint] = useState("");
  const [level, setLevel] = useState<number | null>(null);
  const current = useRef<Recognition | null>(null);
  const microphone = useRef<Microphone | null>(null);
  const plain = useRef(false); // усиленный звук не распознаётся: слушаем микрофон напрямую
  const loudest = useRef(0);

  useEffect(() => {
    const recognition = current, opened = microphone;
    return () => {
      const active = recognition.current;
      recognition.current = null;
      active?.abort();
      opened.current?.close();
    };
  }, []);

  useEffect(() => {
    if (state !== "listening") return;
    const started = Date.now();
    const timer = setInterval(() => {
      const now = microphone.current?.level() ?? null;
      setLevel(now);
      loudest.current = Math.max(loudest.current, now ?? 0);
      if (Date.now() - started < HINT_MS) return;
      setHint(now === null || loudest.current >= AUDIBLE
        ? "Слова не распознаются. Говорите чётче или откройте сайт в другом браузере: Chrome или Edge."
        : "Вас почти не слышно. Говорите громче или проверьте, какой микрофон выбран в браузере.");
    }, 100);
    return () => { clearInterval(timer); setLevel(null); setHint(""); };
  }, [state]);

  function cancel() {
    const active = current.current;
    current.current = null;
    active?.abort();
    setState("off"); setHeard("");
  }
  function close() {
    cancel();
    microphone.current?.close();
    microphone.current = null;
  }

  /** `onEnd` получает распознанный текст и код ошибки браузера, если она была. */
  async function listen(onEnd: (text: string, error: string | null) => void) {
    cancel();
    const recognition = createRecognition(locale);
    if (!recognition) return;
    current.current = recognition;
    setState("opening");
    if (!plain.current && !microphone.current?.alive()) {
      microphone.current?.close();
      const opened = await openMicrophone();
      if (current.current !== recognition) { opened?.close(); return; }
      microphone.current = opened;
    }
    const source = plain.current ? null : microphone.current;
    let text = "";
    let error: string | null = null;
    let pause: ReturnType<typeof setTimeout> | undefined;
    loudest.current = 0;
    const ready = () => { if (current.current === recognition) setState("listening"); };
    const finish = () => {
      clearTimeout(pause);
      if (current.current !== recognition) return;
      current.current = null;
      // Громкий звук был, а слов нет: браузер не принял усиленную дорожку.
      if (source && !text && (loudest.current >= AUDIBLE || (error && error !== "no-speech" && error !== "aborted"))) {
        plain.current = true;
        source.close();
        microphone.current = null;
      }
      setState("off"); setHeard("");
      onEnd(text, error);
    };
    recognition.onstart = ready;
    recognition.onresult = event => {
      if (current.current !== recognition) return;
      text = recognizedText(event);
      ready(); setHeard(text);
      clearTimeout(pause);
      if (text) pause = setTimeout(() => recognition.stop(), PAUSE_MS);
    };
    recognition.onerror = event => { error = event.error; };
    recognition.onend = finish;
    try { if (source) recognition.start(source.track); else recognition.start(); }
    catch { error = "start-failed"; finish(); }
  }

  return { state, heard, hint: heard ? "" : hint, level, listen, cancel, close, stop: () => current.current?.stop() };
}
