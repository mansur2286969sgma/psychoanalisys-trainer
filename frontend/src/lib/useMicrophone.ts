"use client";

import { useEffect, useRef, useState } from "react";
import type { Locale } from "@/lib/expert";
import { createRecognition, openMicrophone, recognizedText, type Recognition } from "@/lib/speech";

const PAUSE_MS = 2500; // такая пауза означает, что фраза закончена

/** Слушает одну фразу за раз. Сам микрофон открыт до `close`, чтобы не терять первые слова. */
export function useMicrophone(locale: Locale) {
  const [state, setState] = useState<"off" | "opening" | "listening">("off");
  const [heard, setHeard] = useState("");
  const current = useRef<Recognition | null>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const trackWorks = useRef(false);
  const plain = useRef(false); // обработанный звук не распознаётся: слушаем микрофон напрямую

  useEffect(() => {
    const recognition = current, microphone = track;
    return () => {
      const active = recognition.current;
      recognition.current = null;
      active?.abort();
      microphone.current?.stop();
    };
  }, []);

  function cancel() {
    const active = current.current;
    current.current = null;
    active?.abort();
    setState("off"); setHeard("");
  }
  function close() {
    cancel();
    track.current?.stop();
    track.current = null;
  }

  /** `onEnd` получает распознанный текст и код ошибки браузера, если она была. */
  async function listen(onEnd: (text: string, error: string | null) => void) {
    cancel();
    const recognition = createRecognition(locale);
    if (!recognition) return;
    current.current = recognition;
    setState("opening");
    if (!plain.current && track.current?.readyState !== "live") {
      const opened = await openMicrophone();
      if (current.current !== recognition) { opened?.stop(); return; }
      track.current = opened;
    }
    const source = plain.current ? null : track.current;
    let text = "";
    let error: string | null = null;
    let pause: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      clearTimeout(pause);
      if (current.current !== recognition) return;
      current.current = null;
      setState("off"); setHeard("");
      onEnd(text, error);
    };
    recognition.onaudiostart = () => { if (current.current === recognition) setState("listening"); };
    recognition.onresult = event => {
      if (current.current !== recognition) return;
      text = recognizedText(event);
      setState("listening"); setHeard(text);
      clearTimeout(pause);
      if (text) { trackWorks.current ||= Boolean(source); pause = setTimeout(() => recognition.stop(), PAUSE_MS); }
    };
    recognition.onerror = event => {
      error = event.error;
      if (source && !trackWorks.current && error !== "aborted") {
        plain.current = true;
        source.stop();
        track.current = null;
      }
    };
    recognition.onend = finish;
    try { if (source) recognition.start(source); else recognition.start(); }
    catch { error = "start-failed"; finish(); }
  }

  return { state, heard, listen, cancel, close, stop: () => current.current?.stop() };
}
