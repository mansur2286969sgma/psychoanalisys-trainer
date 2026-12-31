"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FIGURES, PatientFigure, type FigureKind, type FigureMood } from "@/components/PatientFigure";
import { SessionReview } from "@/components/SessionReview";
import { api, type CaseItem, type LiveMoment, type LiveSessionItem, type TrajectoryPoint } from "@/lib/api";
import { useLocale } from "@/lib/locale";
import { formatTime, pickVoice, recognitionError, startSpeaking, stopSpeaking } from "@/lib/speech";
import { useMicrophone } from "@/lib/useMicrophone";

type Turn = { id: number; role: "student" | "patient"; content: string; moment?: LiveMoment };
type Phase = "setup" | "live" | "after" | "review";

const FIGURE_KEY = "aisana-patient-figure";
const SILENCE_MS = 5000;
const SEND_DELAY_MS = 900;
const QUIET_ROUNDS = 8; // сколько раз подряд снова слушать, если студент молчит (около минуты)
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

function readFigureKind(): FigureKind {
  try { return localStorage.getItem(FIGURE_KEY) === "silhouette" ? "silhouette" : "armchair"; } catch { return "armchair"; }
}

/** Первая консультация: живой разговор с пациентом на время, голосом или текстом. */
export function LiveSession({ caseItem, past, onFinished, onBack }: { caseItem: CaseItem; past: LiveSessionItem[]; onFinished: () => void; onBack: () => void }) {
  const { t, locale } = useLocale();
  const [phase, setPhase] = useState<Phase>("setup");
  const [before, setBefore] = useState(5);
  const [after, setAfter] = useState(5);
  const [minutes, setMinutes] = useState(15);
  const [voiceOn, setVoiceOn] = useState(true);
  const [handsFree, setHandsFree] = useState(true);
  const [figureKind, setFigureKind] = useState<FigureKind>(readFigureKind);
  const [showText, setShowText] = useState(true);
  const [sessionId, setSessionId] = useState("");
  const [endsAt, setEndsAt] = useState(0);
  const [now, setNow] = useState(0);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [points, setPoints] = useState<TrajectoryPoint[]>([]);
  const [status, setStatus] = useState<"idle" | "thinking" | "silence" | "speaking">("idle");
  const [moment, setMoment] = useState<LiveMoment | null>(null);
  const [complete, setComplete] = useState(false); // ответ получен целиком, пациента можно перебить
  const [pending, setPending] = useState("");
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const canListen = useSyncExternalStore(never, () => "SpeechRecognition" in window || "webkitSpeechRecognition" in window, () => false);
  const voices = useSyncExternalStore(subscribeVoices, voiceCount, () => 0);
  const hasVoice = voices > 0 && pickVoice(window.speechSynthesis.getVoices(), locale, caseItem.patientGender) !== null;

  const microphone = useMicrophone(locale);
  const typedInput = useRef<HTMLInputElement | null>(null);
  const corrected = useRef(false); // в поле — исправленная фраза из микрофона, а не напечатанная
  const sendTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const run = useRef(0); // номер консультации: ответы из уже законченной не принимаются
  const step = useRef(0); // номер действия: кто начал последним, тот и управляет голосом и микрофоном
  const nextId = useRef(0);

  useEffect(() => {
    const session = run, action = step, timer = sendTimer;
    return () => {
      session.current += 1;
      action.current += 1;
      clearTimeout(timer.current);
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

  async function say(text: string, byVoice: boolean) {
    const session = run.current;
    const mine = ++step.current;
    const askedId = nextId.current++, replyId = nextId.current++;
    const speaker = voiceOn ? startSpeaking(locale, caseItem.patientGender) : null;
    let hard: LiveMoment | undefined;
    let failed = false;
    let queue: Promise<unknown> = Promise.resolve();
    setPending(""); setError(""); setMoment(null); setComplete(false); setStatus("thinking");
    setTurns(list => [...list, { id: askedId, role: "student", content: text }]);

    function show(sentence: string) {
      if (failed || run.current !== session) return;
      setTurns(list => list.some(turn => turn.id === replyId)
        ? list.map(turn => turn.id === replyId ? { ...turn, content: `${turn.content} ${sentence}` } : turn)
        : [...list, { id: replyId, role: "patient", content: sentence, moment: hard }]);
      if (step.current !== mine) return;
      setStatus("speaking");
      speaker?.say(sentence, hard);
    }
    try {
      const result = await api.sayLive(sessionId, text, event => {
        if (run.current !== session) return;
        if (event.type === "say") queue = queue.then(() => show(event.text));
        else if (event.moment) {
          hard = event.moment;
          setMoment(hard);
          // Пациент молчит, пока модель думает: пауза и ожидание идут одновременно.
          if (hard === "silence") { setStatus("silence"); queue = wait(SILENCE_MS); }
        }
      });
      await queue;
      if (run.current !== session) return;
      setPoints(list => [...list, result.point]);
      setComplete(true);
      await speaker?.finished();
    } catch (reason) {
      failed = true;
      if (run.current !== session) return;
      // Реплика не дошла до пациента: возвращаем её в поле, чтобы можно было повторить.
      stopSpeaking();
      setTurns(list => list.filter(turn => turn.id !== askedId && turn.id !== replyId));
      setTyped(text); setMoment(null); setStatus("idle");
      setError(reason instanceof Error ? reason.message : String(reason));
      return;
    }
    if (run.current !== session || step.current !== mine) return;
    setStatus("idle");
    if (byVoice && handsFree && Date.now() < endsAt && document.activeElement !== typedInput.current) listen();
  }

  function listen(quietRounds = 0) {
    const mine = ++step.current;
    clearTimeout(sendTimer.current);
    stopSpeaking();
    setPending(""); setError(""); setStatus("idle");
    void microphone.listen((text, code) => {
      if (step.current !== mine) return;
      if (text) {
        setPending(text);
        sendTimer.current = setTimeout(() => void say(text, true), SEND_DELAY_MS);
        return;
      }
      const quiet = code === null || code === "no-speech";
      if (quiet && handsFree && quietRounds < QUIET_ROUNDS && Date.now() < endsAt) { sendTimer.current = setTimeout(() => { if (step.current === mine) listen(quietRounds + 1); }, 300); return; }
      const message = recognitionError(code ?? "no-speech");
      if (message) setError(message);
    });
  }

  /** Студент начал печатать или исправлять: микрофон не должен вмешиваться. */
  function takeOver() {
    step.current += 1;
    clearTimeout(sendTimer.current);
    microphone.cancel();
  }
  function correct() {
    takeOver();
    corrected.current = true;
    setTyped(pending); setPending("");
    typedInput.current?.focus();
  }

  function typeReply(event: React.FormEvent) {
    event.preventDefault();
    const text = typed.trim();
    if (!text || busy || pending) return;
    setTyped("");
    void say(text, corrected.current);
    corrected.current = false;
  }

  function end() {
    run.current += 1;
    takeOver();
    microphone.close();
    stopSpeaking();
    setPending(""); setStatus("idle"); setAfter(before); setPhase("after");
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

  const listening = microphone.state !== "off";
  const busy = status !== "idle" || listening;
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
    <fieldset className="live-figures"><legend>{t("Как выглядит пациент")}</legend>
      {FIGURES.map(([kind, name]) => <label key={kind}>
        <PatientFigure kind={kind} gender={caseItem.patientGender} age={caseItem.patientAge} mood="calm" speaking={false} />
        <span><input type="radio" name="figure" checked={figureKind === kind} onChange={() => { setFigureKind(kind); try { localStorage.setItem(FIGURE_KEY, kind); } catch { /* Выбор просто не запомнится. */ } }} /> {t(name)}</span>
      </label>)}
    </fieldset>
    <label className="live-check"><input type="checkbox" checked={voiceOn} onChange={event => setVoiceOn(event.target.checked)} /> {t("Пациент отвечает голосом")}</label>
    {canListen && <label className="live-check"><input type="checkbox" checked={handsFree} onChange={event => setHandsFree(event.target.checked)} /> {t("Микрофон включается сам после ответа пациента")}</label>}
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
    const caption = microphone.state === "opening" ? "Включаю микрофон…"
      : microphone.state === "listening" ? "Слушаю вас, говорите"
      : status === "thinking" ? "Пациент думает…"
      : moment && status !== "idle" ? MOMENTS[moment].live
      : status === "speaking" ? "Пациент говорит…"
      : timeUp ? "Время вышло" : "Ваша очередь";
    // Слёзы или злость не проходят сами: поза держится, пока студент не ответит.
    const figure: FigureMood = moment ?? (listening ? "listening" : status === "thinking" ? "thinking" : "calm");
    return <section className="live-session is-live">
      <div className="live-top">
        <h2>{caseItem.title}</h2>
        <p className={left <= 60 ? "live-timer is-ending" : "live-timer"}><span className="sr-only">{t("Осталось")}: </span>{formatTime(left)}</p>
      </div>
      <div className="live-stage">
        <PatientFigure kind={figureKind} gender={caseItem.patientGender} age={caseItem.patientAge} mood={figure} speaking={status === "speaking"} />
        <p className="live-caption" aria-live="polite">{t(caption)}</p>
        {microphone.level !== null && <div className="live-level" aria-hidden="true"><span style={{ width: `${Math.round(microphone.level * 100)}%` }} /></div>}
        {microphone.state === "listening" && <p className="live-heard">{microphone.heard || "…"}</p>}
        {microphone.hint && <p className="live-hint" role="status">{t(microphone.hint)}</p>}
        {pending && <div className="live-pending">
          <p>«{pending}»</p>
          <div className="live-actions">
            <button type="button" className="button-secondary" onClick={correct}>{t("Исправить")}</button>
            <button type="button" className="button-secondary" onClick={() => listen()}>{t("Сказать заново")}</button>
          </div>
        </div>}
        {!pending && !listening && status !== "thinking" && status !== "silence" && lastReply && (showText || !voiceOn || !hasVoice) && <p className="live-reply">{lastReply.content}</p>}
      </div>
      {timeUp ? <p className="inline-notice">{t("Время вышло. В настоящей консультации здесь нужно мягко закончить разговор.")}</p>
        : left <= 60 && <p className="inline-notice">{t("Осталась минута: пора подводить итог.")}</p>}
      {alert}
      <div className="live-actions">
        {canListen && (microphone.state === "listening"
          ? <button type="button" className="button-primary live-mic" onClick={microphone.stop}>{t("Закончить фразу")}</button>
          : status === "speaking" && complete && !timeUp
            ? <button type="button" className="button-primary live-mic" onClick={() => listen()}>{t("Перебить")}</button>
            : <button type="button" className="button-primary live-mic" disabled={busy || Boolean(pending) || timeUp} onClick={() => listen()}>{t("Говорить")}</button>)}
        <button type="button" className="button-secondary" onClick={end}>{t("Завершить консультацию")}</button>
      </div>
      <form className="chat-form" onSubmit={typeReply}>
        <input ref={typedInput} value={typed} maxLength={2000} onFocus={() => { if (listening && !microphone.heard) takeOver(); }} onChange={event => setTyped(event.target.value)} aria-label={t("Реплика пациенту")} placeholder={t(canListen ? "Или напечатайте реплику" : "Напечатайте реплику")} disabled={timeUp} />
        <button type="submit" className="button-secondary" disabled={!typed.trim() || busy || Boolean(pending) || timeUp}>{t("Сказать")}</button>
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
