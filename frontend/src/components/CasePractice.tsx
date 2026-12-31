"use client";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { SessionReview } from "@/components/SessionReview";
import { api, ApiError, type Answer, type CaseItem, type ChatTurn, type Concept, type LearningMaterial, type PatientMood, type Reasoning, type TrajectoryPoint } from "@/lib/api";
import { useLocale } from "@/lib/locale";
import { rules } from "@/lib/expert";
import Feedback from "./Feedback";

type Draft = Reasoning & { hypothesis: string };
const emptyDraft = (): Draft => ({ hypothesis:"",conceptIds:[],observationIndices:[],alternative:"",question:"",dialogueQuotes:[] });
function readDraft(key: string): Draft {
  if (typeof window === "undefined") return emptyDraft();
  try { const item=JSON.parse(localStorage.getItem(key) ?? "null");
    if (item && typeof item.hypothesis==="string" && typeof item.alternative==="string" && typeof item.question==="string"
      && Array.isArray(item.conceptIds) && item.conceptIds.every((id: unknown)=>typeof id==="string")
      && Array.isArray(item.observationIndices) && item.observationIndices.every((id: unknown)=>Number.isInteger(id))) return item;
  } catch { /* Drafts are optional. */ }
  return emptyDraft();
}
function readChat(key: string): ChatTurn[] {
  if (typeof window === "undefined") return [];
  try {
    const item = JSON.parse(localStorage.getItem(key) ?? "null");
    if (Array.isArray(item) && item.every((t: unknown) =>
      typeof t === "object" && t !== null &&
      ((t as ChatTurn).role === "student" || (t as ChatTurn).role === "patient") &&
      typeof (t as ChatTurn).content === "string"
    )) return item;
  } catch { /* Chat history is optional. */ }
  return [];
}
export default function CasePractice({caseItem}: {caseItem:CaseItem}) {
  const {data:session}=useSession();
  const identity=session?.user.id ?? "demo-student";
  return <PracticeSession key={`${caseItem.id}:${identity}`} caseItem={caseItem} studentId={identity} />;
}
function PracticeSession({caseItem,studentId}: {caseItem:CaseItem;studentId:string}) {
  const {t,locale}=useLocale();
  const storageKey=`aisana-reasoning:${studentId}:${caseItem.id}`;
  const chatStorageKey=`aisana-chat:${studentId}:${caseItem.id}`;
  const [draft,setDraft]=useState<Draft>(()=>readDraft(storageKey));
  const [material,setMaterial]=useState<LearningMaterial|null>(null);
  const [concepts,setConcepts]=useState<Concept[]>([]);
  const [answer,setAnswer]=useState<Answer|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [saved,setSaved]=useState(false);
  const [currentStep,setCurrentStep]=useState(1);
  const [socraticHint,setSocraticHint]=useState<{step:number;question:string}|null>(null);
  const [hintBusy,setHintBusy]=useState(false);
  const [staticFallback,setStaticFallback]=useState(0);
  const [assessmentMode,setAssessmentMode]=useState<"learning"|"exam">("learning");
  useEffect(()=>{
    let cancelled=false;
    Promise.all([api.getLearning(caseItem.id,studentId),api.getConcepts("student")]).then(([learning,all])=>{
      if(!cancelled){setMaterial(learning);setConcepts(all);}
    }).catch(reason=>{if(!cancelled)setError(reason instanceof Error?reason.message:String(reason));});
    return ()=>{cancelled=true;};
  },[caseItem.id,studentId]);
  function update(change:Partial<Draft>) {
    const next={...draft,...change};setDraft(next);
    try{localStorage.setItem(storageKey,JSON.stringify(next));setSaved(true);}catch{setSaved(false);}
  }
  function reset() { setDraft(emptyDraft());setAnswer(null);setSaved(false);try{localStorage.removeItem(storageKey);}catch{} }
  async function submit(event:React.FormEvent) {
    event.preventDefault();setBusy(true);setError("");
    try {
      const {hypothesis,...rest}=draft;
      const reasoning={...rest,confidence:rest.confidence??50};
      const result=await api.submitAnswer(caseItem.id,hypothesis,studentId,reasoning,assessmentMode);
      setAnswer(result);
      setMaterial(await api.getLearning(caseItem.id,studentId));
    } catch(reason){setError(reason instanceof Error?reason.message:String(reason));}finally{setBusy(false);}
  }
  function download() {
    if(!answer)return;
    const blob=new Blob([JSON.stringify({caseTitle:caseItem.title,answer},null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);const link=document.createElement("a");link.href=url;link.download=`case-analysis-${caseItem.id}.json`;link.click();URL.revokeObjectURL(url);
  }
  const example=material?.workedExample;
  const lookup:Record<string,string>={dreams:"dreamwork",superego:"conflict",unconscious:"repression",defenses:"resistance",interpretation:"dreamwork","free-association":"dreamwork"};
  const isExam = assessmentMode === "exam";
  const quotes=draft.dialogueQuotes??[];
  function toggleQuote(text:string) {
    setCurrentStep(2);
    update({dialogueQuotes:quotes.includes(text)?quotes.filter(q=>q!==text):[...quotes,text].slice(-10)});
  }
  async function askHint(stepOverride?:number) {
    if(isExam||hintBusy)return;
    const targetStep=stepOverride??currentStep;
    setCurrentStep(targetStep);setHintBusy(true);setError("");
    const conceptNames=draft.conceptIds.map(id=>concepts.find(c=>c.id===id)?.name??id);
    const quoteTexts=[...draft.observationIndices.map(idx=>material?.observations[idx]).filter((q):q is string=>Boolean(q)),...quotes];
    try {
      const res=await api.requestHint(caseItem.id,targetStep,{concepts:conceptNames,quotes:quoteTexts,hypothesis:draft.hypothesis,alternative:draft.alternative,question:draft.question},assessmentMode);
      setSocraticHint({step:targetStep,question:res.question});
      setStaticFallback(0);
    } catch(reason) {
      if(reason instanceof ApiError&&(reason.status===403||reason.status===429)){
        setError(reason.message);
      }else{
        setStaticFallback(value=>Math.min(value+1,2));
      }
    } finally {
      setHintBusy(false);
    }
  }
  const renderStepHint=(step:number)=>!isExam&&socraticHint?.step===step?(
    <aside className="learning-hint" style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:"12px",flexWrap:"wrap"}}>
      <p style={{margin:0,flex:"1 1 220px"}}>{socraticHint.question}</p>
      <button type="button" className="button-secondary" onClick={()=>askHint(step)} disabled={hintBusy}>{t("Ещё вопрос")}</button>
    </aside>
  ):null;
  return <div className="practice-workspace">
    <div className="practice-toolbar"><h3>{t("Разбор по шагам")}</h3><button className="button-secondary" type="button" onClick={()=>askHint()} disabled={isExam||hintBusy}>{t(hintBusy?"Думаем…":"Задай мне вопрос")}</button></div>
    <p className="inline-notice">{t("Без ИИ проверяем структуру ответа и выбранные концепции. Качество рассуждения оценивает преподаватель.")}</p>
    <fieldset className="assessment-mode" disabled={busy||!!answer}><legend>{t("Режим оценки")}</legend>
      <label><input type="radio" name="assessment-mode" checked={assessmentMode==="learning"} onChange={()=>setAssessmentMode("learning")}/><span><strong>{t("Учебный")}</strong> — {t("подсказки и объяснение ошибок")}</span></label>
      <label><input type="radio" name="assessment-mode" checked={assessmentMode==="exam"} onChange={()=>{setAssessmentMode("exam");setSocraticHint(null);setStaticFallback(0);}}/><span><strong>{t("Экзаменационный")}</strong> — {t("строгий итоговый балл")}</span></label>
    </fieldset>
    {isExam&&<p className="inline-notice">{t("В экзаменационном режиме подсказки отключены.")}</p>}
    <PatientChat caseId={caseItem.id} storageKey={chatStorageKey} assessmentMode={assessmentMode} marked={quotes} onToggleQuote={toggleQuote} />
    {!isExam&&staticFallback>=1&&<aside className="learning-hint"><strong>{t("Сначала отделите факт от интерпретации.")}</strong><p>{t("Выберите цитату, предложите гипотезу, назовите альтернативу и вопрос, который поможет их различить.")}</p></aside>}
    {!isExam&&staticFallback>=2&&<aside className="learning-hint"><strong>{t("Связанные концепции")}</strong>{caseItem.concepts.map(concept=>{
      const rule=rules.find(item=>item.id===(lookup[concept.id]??concept.id));
      return <p key={concept.id}><strong>{t(concept.name)}.</strong> {rule?.definition[locale]??t(concept.description)}</p>;
    })}<Link href="/expert">{t("Открыть базу знаний")}</Link></aside>}
    {error&&<p role="alert" className="error-panel">{t(error)}</p>}
    <form onSubmit={submit} className="reasoning-form">
      {renderStepHint(1)}
      <fieldset disabled={busy||!material} onFocus={()=>setCurrentStep(1)} onClick={()=>setCurrentStep(1)}><legend>1. {t("Выберите концепции")}</legend><div className="concept-picker">{concepts.map(concept=><label className="concept-choice" key={concept.id}><input type="checkbox" checked={draft.conceptIds.includes(concept.id)} onChange={()=>{setCurrentStep(1);update({conceptIds:draft.conceptIds.includes(concept.id)?draft.conceptIds.filter(id=>id!==concept.id):[...draft.conceptIds,concept.id]});}}/><span>{t(concept.name)}</span></label>)}</div></fieldset>
      {renderStepHint(2)}
      <fieldset disabled={busy||!material} onFocus={()=>setCurrentStep(2)} onClick={()=>setCurrentStep(2)}><legend>2. {t("Выберите наблюдения из кейса")}</legend>{material?.observations.map((observation,index)=><label className="observation-choice" key={index}><input type="checkbox" checked={draft.observationIndices.includes(index)} onChange={()=>{setCurrentStep(2);update({observationIndices:draft.observationIndices.includes(index)?draft.observationIndices.filter(i=>i!==index):[...draft.observationIndices,index]});}}/><span>{observation}</span></label>)}
        <p className="dialogue-quotes-title"><strong>{t("Из диалога с пациентом")}</strong> — {t("отмечайте реплики пациента кнопкой «+ наблюдение»")}</p>
        {quotes.map(quote=><label className="observation-choice is-dialogue" key={quote}><input type="checkbox" checked onChange={()=>toggleQuote(quote)}/><span>{t("Пациент")}: «{quote}»</span></label>)}</fieldset>
      {renderStepHint(3)}
      <label>3. {t("Ваша рабочая гипотеза")}<textarea required maxLength={10000} value={draft.hypothesis} onFocus={()=>setCurrentStep(3)} onChange={event=>{setCurrentStep(3);update({hypothesis:event.target.value});}} placeholder={t("Объясните, как выбранное наблюдение связано с концепцией.")}/></label>
      <label className="confidence-field">{t("Насколько вы уверены в гипотезе?")} <strong>{draft.confidence??50}%</strong><input type="range" min={0} max={100} step={10} value={draft.confidence??50} onChange={event=>update({confidence:Number(event.target.value)})}/><small>{t("Сравним с оценкой: так видно, переоцениваете ли вы свои интерпретации.")}</small></label>
      {renderStepHint(4)}
      <label>4. {t("Альтернативное объяснение")}<textarea maxLength={10000} value={draft.alternative} onFocus={()=>setCurrentStep(4)} onChange={event=>{setCurrentStep(4);update({alternative:event.target.value});}} placeholder={t("Что ещё может объяснять поведение?")}/></label>
      {renderStepHint(5)}
      <label>5. {t("Уточняющий вопрос")}<textarea maxLength={10000} value={draft.question} onFocus={()=>setCurrentStep(5)} onChange={event=>{setCurrentStep(5);update({question:event.target.value});}} placeholder={t("Какой вопрос поможет проверить вашу гипотезу?")}/></label>
      <div className="practice-toolbar"><button className="button-primary" type="submit" disabled={busy||!material||!draft.hypothesis.trim()||!draft.conceptIds.length}>{t(busy?"Оцениваем…":"Сохранить разбор")}</button><button className="button-secondary" type="button" disabled={busy} onClick={reset}>{t("Очистить черновик")}</button><small role="status">{saved?t("Черновик сохранён в этом браузере"):t("Черновик восстанавливается при возвращении к кейсу")}</small></div>
    </form>
    {answer&&<><h3>{t("Результат последней сохранённой попытки")}</h3><Feedback evaluation={answer.evaluation}/><button className="button-secondary" type="button" onClick={download}>{t("Скачать свой разбор")}</button></>}
    {example?<details className="worked-example"><summary>{t(caseItem.source === "ai" ? "Разбор модели после попытки" : "Разбор преподавателя после попытки")}</summary><p>{t("Это один из вариантов интерпретации. Обоснованные альтернативы допустимы.")}</p><h4>{t("Предыстория")}</h4><p>{example.background}</p><h4>{t("Скрытый конфликт")}</h4><p>{example.conflict}</p><h4>{t("Наблюдения и улики")}</h4><ul>{example.evidence.map((item,index)=><li key={index}>{item}</li>)}</ul><h4>{t("Возможные интерпретации")}</h4><ul>{example.interpretations.map((item,index)=><li key={index}>{item}</li>)}</ul></details>:<p className="learning-locked">{t("Учебный разбор откроется после сохранения вашей попытки.")}</p>}
  </div>;
}

function PatientChat({caseId,storageKey,assessmentMode,marked,onToggleQuote}:{caseId:string;storageKey:string;assessmentMode:"learning"|"exam";marked:string[];onToggleQuote:(text:string)=>void}) {
  const {t}=useLocale();
  const [history,setHistory]=useState<ChatTurn[]>(()=>readChat(storageKey));
  const [stateLabel,setStateLabel]=useState<PatientMood>("настороже");
  const [points,setPoints]=useState<TrajectoryPoint[]>([]);
  const [secrets,setSecrets]=useState({revealed:0,total:0});
  const [note,setNote]=useState("");
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{
    let cancelled=false;
    api.getPatientChatHistory(caseId).then(data=>{
      if(cancelled)return;
      setStateLabel(data.stateLabel);
      setPoints(data.trajectory??[]);
      setSecrets({revealed:data.revealed??0,total:data.hiddenTotal??0});
      const loaded:ChatTurn[]=data.messages.map(item=>({role:item.role,content:item.content}));
      setHistory(loaded);
      try{
        if(loaded.length>0)localStorage.setItem(storageKey,JSON.stringify(loaded));
        else localStorage.removeItem(storageKey);
      }catch{}
    }).catch(()=>{/* Fallback to localStorage cache if offline. */});
    return ()=>{cancelled=true;};
  },[caseId,storageKey]);
  async function ask(event:React.FormEvent) {
    event.preventDefault();
    const question=message.trim();
    if(!question||busy)return;
    setBusy(true);setError("");
    try {
      const result=await api.patientChat(caseId,question,history.slice(-20));
      const next:ChatTurn[]=[...history,{role:"student",content:question},{role:"patient",content:result.reply}];
      setHistory(next);
      setStateLabel(result.stateLabel);
      setPoints(prev=>[...prev,result.point]);
      setSecrets({revealed:result.revealed??0,total:result.hiddenTotal??0});
      try{localStorage.setItem(storageKey,JSON.stringify(next));}catch{}
      setMessage("");
    } catch(reason) { setError(reason instanceof Error?reason.message:String(reason)); }
    finally { setBusy(false); }
  }
  async function askSupervisor() {
    setBusy(true);setError("");
    try { setNote((await api.getSupervision(caseId)).note); }
    catch(reason) { setError(reason instanceof Error?reason.message:String(reason)); }
    finally { setBusy(false); }
  }
  async function clearChat() {
    if(busy||assessmentMode==="exam")return;
    setBusy(true);setError("");
    try {
      const res=await api.resetPatientChat(caseId,assessmentMode);
      setStateLabel(res.stateLabel);
      setHistory([]);
      setPoints([]);
      setNote("");
      setSecrets(prev=>({revealed:0,total:prev.total}));
      try{localStorage.removeItem(storageKey);}catch{}
    } catch(reason) { setError(reason instanceof Error?reason.message:String(reason)); }
    finally { setBusy(false); }
  }
  const moodClass=stateLabel==="открыт"?"is-open":stateLabel==="замкнут"?"is-closed":"is-guarded";
  return <section className="patient-chat">
    <div className="practice-toolbar"><h3>{t("Диалог с виртуальным пациентом")}</h3><div className="practice-toolbar">{assessmentMode!=="exam"&&<Link className="button-secondary" href={`/session?case=${caseId}`}>{t("Провести консультацию голосом")}</Link>}<span className={`patient-mood ${moodClass}`} title={t("Состояние пациента")}>{t(stateLabel)}</span>{secrets.total>0&&<span className="chat-badge" title={t("Скрытые детали открываются, когда пациент доверяет вам")}>{t("Готов рассказать")}: {secrets.revealed}/{secrets.total}</span>}<span className="chat-badge">{t("Учебная симуляция")}</span>{history.length>0&&assessmentMode!=="exam"&&<button type="button" className="button-secondary" onClick={clearChat} disabled={busy}>{t("Очистить диалог")}</button>}</div></div>
    <p className="inline-notice">{t("Задавайте вопросы по кейсу. Пациент не раскрывает скрытый конфликт напрямую.")}</p>
    {history.length>0&&<div className="chat-transcript" aria-live="polite">{history.map((turn,index)=><p className={`chat-line ${turn.role}`} key={`${turn.role}-${index}`}><strong>{turn.role==="student"?t("Вы"):t("Пациент")}:</strong> {turn.content}{turn.role==="patient"&&<button type="button" className={`quote-toggle${marked.includes(turn.content)?" is-marked":""}`} aria-pressed={marked.includes(turn.content)} onClick={()=>onToggleQuote(turn.content)}>{marked.includes(turn.content)?t("✓ в наблюдениях"):t("+ наблюдение")}</button>}</p>)}</div>}
    {assessmentMode!=="exam"&&<SessionReview points={points} questions={history.filter(turn=>turn.role==="student").map(turn=>turn.content)}/>}
    {assessmentMode!=="exam"&&points.length>0&&<div className="supervision">
      <button type="button" className="button-secondary" disabled={busy} onClick={askSupervisor}>{t(note?"Обновить записку супервизора":"Записка супервизора")}</button>
      {note&&<aside className="learning-hint"><strong>{t("Супервизор")}:</strong> {note}</aside>}
    </div>}
    {error&&<p role="alert" className="error-panel">{t(error)}</p>}
    <form onSubmit={ask} className="chat-form"><input value={message} maxLength={2000} onChange={event=>setMessage(event.target.value)} placeholder={t("Например: Что вы чувствуете в этот момент?")} aria-label={t("Вопрос пациенту")}/><button className="button-primary" type="submit" disabled={busy||!message.trim()}>{t(busy?"Пациент думает…":"Задать вопрос")}</button></form>
  </section>;
}
