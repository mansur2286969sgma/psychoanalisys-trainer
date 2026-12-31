"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { PatientFigure, type FigureMood } from "@/components/PatientFigure";
import { SessionReview } from "@/components/SessionReview";
import { api, type CaseItem, type LiveMoment, type LiveSessionItem, type TrajectoryPoint } from "@/lib/api";
import { useLocale } from "@/lib/locale";
import { createRecognition, formatTime, openMicrophone, pickVoice, recognitionError, recognizedText, speak, stopSpeaking, type Recognition } from "@/lib/speech";

type Turn = { role: "student" | "patient"; content: string; moment?: LiveMoment };
type Phase = "setup" | "live" | "after" | "review";

const SILENCE_MS = 5000;
const SEND_DELAY_MS = 1500;
const PAUSE_MS = 2500; // такая пауза в речи студента означает, что фраза закончена
const MOMENTS: Record<LiveMoment, { live: string; title: string; tip: string }> = {
  silence: { live: "Пациент молчит…", title: "Молчание", tip: "Пауза — часть консультации. Можно подождать или сказать: «Не торопитесь, я рядом»." },
  tears: { live: "Пациент плачет", title: "Слёзы", tip: "Не спешите успокаивать и менять тему. Можно назвать чувство и дать время." },
  anger: { live: "Пациент злится", title: "Злость", tip: "Не оправдывайтесь. Признайте чувство и спросите, что именно вызвало давление." },
  doubt: { live: "Пациент сомневается в вас", title: "Сомнение в вас", tip: "Ответьте честно и спокойно, затем спросите, чего он ждёт от встречи." },
};

const never = () => () => {};
function subscribeVoices(callback: () => void) {
  if (!("speechSynthesis" in window)) return () => {};
  window.speechSynthesis.addEventListener("voiceschanged", callback);
  return () => window.speechSynthesis.removeEventListener("voiceschanged", callback);
}
const voiceCount = () => "speechSynthesis" in window ? window.speechSynthesis.getVoices().length : 0;
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function AnxietyScale({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const { t } = useLocale();
  return <label className="confidence-field">{label} <strong>{value} / 10</strong>
    <input type="range" min={0} max={10} step={1} value={value} onChange={event => onChange(Number(event.target.value))} />
    <small>{t("0 — спокойно, 10 — очень тревожно")}</small>
  </label>;
}

/** Первая консультация: живой разговор с пациентом на время, голосом или текстом. */
export function LiveSession({ caseItem, past, onFinished, onBack }: { caseItem: CaseItem; past: LiveSessionItem[]; onFinished: () => void; onBack: () => void }) {
  const { t, locale } = useLocale();
  const [phase, setPhase] = useState<Phase>("setup");
  const [before, setBefore] = useState(5);
  const [after, setAfter] = useState(5);
  const [minutes, setMinutes] = useState(15);
  const [voiceOn, setVoiceOn] = useState(true);
  const [showText, setShowText] = useState(true);
  const [sessionId, setSessionId] = useState("");
  const [endsAt, setEndsAt] = useState(0);
  const [now, setNow] = useState(0);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [points, setPoints] = useState<TrajectoryPoint[]>([]);
  const [status, setStatus] = useState<"idle" | "opening" | "listening" | "thinking" | "silence" | "speaking">("idle");
  const [moment, setMoment] = useState<LiveMoment | null>(null);
  const [heard, setHeard] = useState("");
  const [pending, setPending] = useState("");
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const canListen = useSyncExternalStore(never, () => "SpeechRecognition" in window || "webkitSpeechRecognition" in window, () => false);
  const voices = useSyncExternalStore(subscribeVoices, voiceCount, () => 0);
  const hasVoice = voices > 0 && pickVoice(window.speechSynthesis.getVoices(), locale, caseItem.patientGender) !== null;

  const recognition = useRef<Recognition | null>(null);
  const microphone = useRef<MediaStreamTrack | null>(null);
  const plainMicrophone = useRef(false); // обработанный звук не распознаётся: слушаем микрофон напрямую
  const typedInput = useRef<HTMLInputElement | null>(null);
  const sendTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const run = useRef(0); // меняется при завершении и уходе со страницы: ответы из прошлой сессии игнорируются

  function quiet() {
    if (sendTimer.current) clearTimeout(sendTimer.current);
    recognition.current?.abort();
    recognition.current = null;
    microphone.current?.stop();
    microphone.current = null;
    stopSpeaking();
  }
  useEffect(() => {
    const current = run;
    return () => {
      current.current += 1;
      if (sendTimer.current) clearTimeout(sendTimer.current);
      recognition.current?.abort();
      microphone.current?.stop();
      stopSpeaking();
    };
  }, []);
  useEffect(() => {
    if (phase !== "live") return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [phase]);

  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));
  const timeUp = phase === "live" && left === 0;

  async function begin() {
    setSaving(true); setError("");
    try {
      const started = await api.startLiveSession(caseItem.id, before);
      const startedAt = Date.now();
      setSessionId(started.id);
      setNow(startedAt); setEndsAt(startedAt + minutes * 60_000);
      setTurns([]); setPoints([]); setNote(""); setMoment(null); setStatus("idle");
      setPhase("live");
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setSaving(false); }
  }

  async function say(text: string) {
    const started = run.current;
    setPending(""); setHeard(""); setError(""); setMoment(null); setStatus("thinking");
    setTurns(list => [...list, { role: "student", content: text }]);
    try {
      const result = await api.patientChat(caseItem.id, text, [], true);
      if (run.current !== started) return;
      setMoment(result.moment ?? null);
      if (result.moment === "silence") {
        setStatus("silence");
        await wait(SILENCE_MS);
        if (run.current !== started) return;
      }
      setTurns(list => [...list, { role: "patient", content: result.reply, moment: result.moment }]);
      setPoints(list => [...list, result.point]);
      if (voiceOn) {
        setStatus("speaking");
        await speak(result.reply, locale, caseItem.patientGender, result.moment);
      }
    } catch (reason) {
      if (run.current !== started) return;
      // Реплика не дошла до пациента: возвращаем её в поле, чтобы можно было повторить.
      setTurns(list => list.slice(0, -1));
      setTyped(text);
      setError(reason instanceof Error ? reason.message : String(reason));
    }
    if (run.current === started) setStatus("idle");
  }

  async function listen() {
    if (sendTimer.current) clearTimeout(sendTimer.current);
    stopSpeaking();
    const next = createRecognition(locale);
    if (!next) return;
    let text = "";
    const started = run.current;
    recognition.current = next;
    let pause: ReturnType<typeof setTimeout> | undefined;
    setPending(""); setHeard(""); setError(""); setStatus("opening");
    if (!plainMicrophone.current && microphone.current?.readyState !== "live") microphone.current = await openMicrophone();
    if (run.current !== started) { microphone.current?.stop(); return; }
    const track = plainMicrophone.current ? null : microphone.current;
    next.onaudiostart = () => setStatus("listening");
    next.onresult = event => { text = recognizedText(event); setHeard(text); setStatus("listening"); clearTimeout(pause); if (text) pause = setTimeout(() => next.stop(), PAUSE_MS); };
    next.onerror = event => {
      const message = recognitionError(event.error);
      if (!message) return;
      setError(message);
      if (track) { plainMicrophone.current = true; track.stop(); }
    };
    next.onend = () => {
      clearTimeout(pause);
      if (recognition.current !== next) return;
      recognition.current = null;
      setStatus("idle"); setHeard("");
      if (!text) return;
      setPending(text);
      sendTimer.current = setTimeout(() => void say(text), SEND_DELAY_MS);
    };
    try { if (track) next.start(track); else next.start(); } catch { recognition.current = null; setStatus("idle"); }
  }

  function correct() {
    if (sendTimer.current) clearTimeout(sendTimer.current);
    setTyped(pending); setPending("");
    typedInput.current?.focus();
  }

  function typeReply(event: React.FormEvent) {
    event.preventDefault();
    const text = typed.trim();
    if (!text || status !== "idle" || pending) return;
    setTyped("");
    void say(text);
  }

  function end() {
    run.current += 1;
    quiet();
    setPending(""); setHeard(""); setStatus("idle"); setAfter(before); setPhase("after");
  }

  async function finish() {
    setSaving(true); setError("");
    try {
      await api.finishLiveSession(sessionId, after);
      setPhase("review");
      onFinished();
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setSaving(false); }
  }
  async function askSupervisor() {
    setSaving(true); setError("");
    try { setNote((await api.getSupervision(caseItem.id)).note); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setSaving(false); }
  }

  const alert = error && <p role="alert" className="error-panel">{t(error)}</p>;
  const back = <button type="button" className="button-secondary" onClick={onBack}>{t("Другой пациент")}</button>;
  const lastReply = turns.findLast(turn => turn.role === "patient");
  const asked = turns.filter(turn => turn.role === "student").map(turn => turn.content);

  if (phase === "setup") return <section className="live-session">
    <h2>{caseItem.title}</h2>
    <p>{caseItem.presentingProblem}</p>
    <AnxietyScale label={t("Насколько вам тревожно сейчас, перед консультацией?")} value={before} onChange={setBefore} />
    <fieldset className="live-length"><legend>{t("Длительность")}</legend>
      {[5, 15, 30].map(value => <label key={value}><input type="radio" name="minutes" checked={minutes === value} onChange={() => setMinutes(value)} /> {value} {t("мин")}</label>)}
    </fieldset>
    <label className="live-check"><input type="checkbox" checked={voiceOn} onChange={event => setVoiceOn(event.target.checked)} /> {t("Пациент отвечает голосом")}</label>
    <ul className="live-rules">
      <li>{t("Время идёт, сказанное нельзя стереть. Пациент может замолчать, заплакать, разозлиться или усомниться в вас.")}</li>
      <li>{canListen ? t("Говорите в микрофон или печатайте. Речь распознаёт браузер на своих серверах, поэтому не называйте настоящих имён.") : t("Этот браузер не распознаёт речь: реплики нужно печатать. Для голоса откройте сайт в Chrome или Edge.")}</li>
      {voiceOn && !hasVoice && <li>{t("В браузере нет голоса для этого языка, ответы будут только текстом. Больше голосов есть в Edge.")}</li>}
      <li>{t("Текущий диалог по этому кейсу начнётся заново.")}</li>
    </ul>
    {alert}
    <div className="live-actions">
      <button type="button" className="button-primary" disabled={saving} onClick={begin}>{t("Начать консультацию")}</button>
      {back}
    </div>
  </section>;

  if (phase === "live") {
    const caption = status === "opening" ? "Включаю микрофон…"
      : status === "listening" ? "Слушаю вас, говорите"
      : status === "thinking" ? "Пациент думает…"
      : moment && status !== "idle" ? MOMENTS[moment].live
      : status === "speaking" ? "Пациент говорит…"
      : timeUp ? "Время вышло" : "Ваша очередь";
    // Слёзы или злость не проходят сами: поза держится, пока студент не ответит.
    const figure: FigureMood = moment ?? (status === "thinking" || status === "listening" ? status : "calm");
    return <section className="live-session is-live">
      <div className="live-top">
        <h2>{caseItem.title}</h2>
        <p className={left <= 60 ? "live-timer is-ending" : "live-timer"}><span className="sr-only">{t("Осталось")}: </span>{formatTime(left)}</p>
      </div>
      <div className="live-stage" data-status={status}>
        <PatientFigure gender={caseItem.patientGender} age={caseItem.patientAge} mood={figure} speaking={status === "speaking"} />
        <p className="live-caption" aria-live="polite">{t(caption)}</p>
        {status === "listening" && <p className="live-heard">{heard || "…"}</p>}
        {pending && <div className="live-pending">
          <p>«{pending}»</p>
          <div className="live-actions">
            <button type="button" className="button-secondary" onClick={correct}>{t("Исправить")}</button>
            <button type="button" className="button-secondary" onClick={listen}>{t("Сказать заново")}</button>
          </div>
        </div>}
        {!pending && status !== "opening" && status !== "listening" && status !== "thinking" && status !== "silence" && lastReply && (showText || !voiceOn || !hasVoice) && <p className="live-reply">{lastReply.content}</p>}
      </div>
      {timeUp ? <p className="inline-notice">{t("Время вышло. В настоящей консультации здесь нужно мягко закончить разговор.")}</p>
        : left <= 60 && <p className="inline-notice">{t("Осталась минута: пора подводить итог.")}</p>}
      {alert}
      <div className="live-actions">
        {canListen && (status === "listening"
          ? <button type="button" className="button-primary live-mic" onClick={() => recognition.current?.stop()}>{t("Закончить фразу")}</button>
          : <button type="button" className="button-primary live-mic" disabled={status !== "idle" || Boolean(pending) || timeUp} onClick={listen}>{t("Говорить")}</button>)}
        <button type="button" className="button-secondary" onClick={end}>{t("Завершить консультацию")}</button>
      </div>
      <form className="chat-form" onSubmit={typeReply}>
        <input ref={typedInput} value={typed} maxLength={2000} onChange={event => setTyped(event.target.value)} aria-label={t("Реплика пациенту")} placeholder={t(canListen ? "Или напечатайте реплику" : "Напечатайте реплику")} disabled={timeUp} />
        <button type="submit" className="button-secondary" disabled={!typed.trim() || status !== "idle" || Boolean(pending) || timeUp}>{t("Сказать")}</button>
      </form>
      {voiceOn && hasVoice && <label className="live-check"><input type="checkbox" checked={showText} onChange={event => setShowText(event.target.checked)} /> {t("Показывать ответ текстом")}</label>}
    </section>;
  }

  if (phase === "after") return <section className="live-session">
    <h2>{t("Консультация закончилась")}</h2>
    <AnxietyScale label={t("Насколько вам тревожно теперь?")} value={after} onChange={setAfter} />
    {alert}
    <button type="button" className="button-primary" disabled={saving} onClick={finish}>{t("Посмотреть разбор")}</button>
  </section>;

  const hard = turns.flatMap((turn, index) => turn.moment ? [{ ...turn, moment: turn.moment, answer: turns[index + 1]?.content }] : []);
  return <section className="live-session">
    <h2>{t("Разбор консультации")}</h2>
    <p className="live-anxiety"><strong>{before} → {after}</strong> {t("тревога до и после")}</p>
    {past.length < 3 && <p>{t("Одна сессия ещё ничего не доказывает. Смотрите, как меняется тревога за несколько консультаций.")}</p>}
    {hard.length > 0 && <><h3>{t("Трудные моменты")}</h3>
      <ul className="live-moments">{hard.map((item, index) => <li key={index}>
        <strong>{t(MOMENTS[item.moment].title)}</strong>
        <p>{t("Пациент")}: «{item.content}»</p>
        <p>{item.answer ? <>{t("Вы")}: «{item.answer}»</> : t("Вы не успели ответить.")}</p>
        <p className="live-tip">{t(MOMENTS[item.moment].tip)}</p>
      </li>)}</ul></>}
    <SessionReview points={points} questions={asked} />
    {asked.length > 0 && <div className="supervision">
      <button type="button" className="button-secondary" disabled={saving} onClick={askSupervisor}>{t(note ? "Обновить записку супервизора" : "Записка супервизора")}</button>
      {note && <aside className="learning-hint"><strong>{t("Супервизор")}:</strong> {note}</aside>}
    </div>}
    {alert}
    {turns.length > 0 && <details className="live-transcript"><summary>{t("Весь разговор")}</summary>
      <div className="chat-transcript">{turns.map((turn, index) => <p key={index} className={`chat-line ${turn.role}`}><strong>{t(turn.role === "student" ? "Вы" : "Пациент")}:</strong> {turn.content}</p>)}</div>
    </details>}
    <div className="live-actions">
      <button type="button" className="button-primary" onClick={() => { setBefore(after); setPhase("setup"); }}>{t("Провести ещё одну")}</button>
      <Link className="button-secondary" href={`/cases#${caseItem.id}`}>{t("Перейти к разбору кейса")}</Link>
      {back}
    </div>
  </section>;
}
