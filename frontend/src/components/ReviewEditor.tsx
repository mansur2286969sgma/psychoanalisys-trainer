"use client";
import {useState} from "react";
import {api,type Answer,type Evaluation} from "@/lib/api";
import {useLocale} from "@/lib/locale";
export default function ReviewEditor({answer,onSaved}:{answer:Answer;onSaved:(evaluation:Evaluation)=>void}) {
  const {t}=useLocale();
  const [comment,setComment]=useState(answer.evaluation.teacherReview?.comment??"");
  const [score,setScore]=useState<string>(answer.evaluation.teacherReview?.score?.toString()??"");
  const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [saved,setSaved]=useState(false);
  async function submit(event:React.FormEvent){event.preventDefault();setBusy(true);setError("");setSaved(false);
    try{onSaved(await api.reviewAnswer(answer.id,comment,score===""?null:Number(score)));setSaved(true);}catch(reason){setError(reason instanceof Error?reason.message:String(reason));}finally{setBusy(false);}
  }
  return <form className="review-editor" onSubmit={submit}><h4>{t("Проверка преподавателя")}</h4><label>{t("Комментарий преподавателя")}<textarea required maxLength={10000} value={comment} onChange={event=>{setComment(event.target.value);setSaved(false);}}/></label><label>{t("Итоговая оценка (необязательно)")}<input type="number" min={0} max={100} step={1} value={score} onChange={event=>{setScore(event.target.value);setSaved(false);}}/></label><button className="button-secondary" disabled={busy||!comment.trim()} type="submit">{t(busy?"Сохраняем…":"Сохранить проверку")}</button>{saved&&<p role="status">{t("Проверка сохранена. Студент увидит её в истории.")}</p>}{error&&<p role="alert" className="error-panel">{t(error)}</p>}</form>;
}
