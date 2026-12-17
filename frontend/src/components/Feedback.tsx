"use client";
import type { Evaluation } from "@/lib/api";
import { useLocale } from "@/lib/locale";
import { finalScore, GAP_THRESHOLD } from "@/lib/calibration";
import { FreudSources } from "./FreudSources";
export default function Feedback({ evaluation }: { evaluation: Evaluation }) {
  const { t } = useLocale();
  return <section className="feedback-panel" aria-live="polite">
    <div className="feedback-score">{evaluation.score}<small>/100</small></div>
    <div><p className="eyebrow">{t("ОБРАТНАЯ СВЯЗЬ")}</p><p>{evaluation.feedback}</p>
      {evaluation.assessmentMode&&<p className="inline-notice">{evaluation.assessmentMode==="exam"?t("Экзаменационный режим: итоговый балл зафиксирован."):t("Учебный режим: балл сопровождается подсказками для улучшения.")}</p>}
      {evaluation.rubric && <table className="rubric-table"><caption>{t("Баллы за структуру")}</caption><tbody>{evaluation.rubric.map(item=><tr key={item.id}><th scope="row">{t(({concepts:"Выбор концепций",hypothesis:"Текст гипотезы заполнен",observations:"Выбраны цитаты из кейса",alternative:"Альтернатива заполнена",question:"Вопрос заполнен"} as Record<string,string>)[item.id]??item.id)}</th><td>{item.points}/{item.maximum}</td></tr>)}</tbody></table>}
      {evaluation.reasoning?.confidence!==undefined&&(()=>{
        const gap=evaluation.reasoning.confidence-finalScore(evaluation);
        return <p className="calibration-line"><strong>{t("Ваша уверенность")}:</strong> {evaluation.reasoning.confidence}% · {t("оценка")}: {finalScore(evaluation)}/100{gap>GAP_THRESHOLD?` — ${t("уверенность выше, чем подтверждает разбор")}`:gap<-GAP_THRESHOLD?` — ${t("вы недооценили свой разбор")}`:` — ${t("уверенность совпала с оценкой")}`}</p>;
      })()}
      {evaluation.supportingEvidence.length>0&&<div><strong>{t("Выбранные наблюдения")}</strong><ul>{evaluation.supportingEvidence.map((item,index)=><li key={index}>{item}</li>)}</ul></div>}
      {evaluation.reasoning&&<div><p><strong>{t("Альтернативное объяснение")}:</strong> {evaluation.reasoning.alternative||"—"}</p><p><strong>{t("Уточняющий вопрос")}:</strong> {evaluation.reasoning.question||"—"}</p></div>}
      {evaluation.identifiedConcepts.length > 0 && <p><strong>{t("Найдены концепции")}:</strong> {evaluation.identifiedConcepts.map(t).join(", ")}</p>}
      {evaluation.missedConcepts.length > 0 && <p><strong>{t("Не упомянуты концепции")}:</strong> {evaluation.missedConcepts.map(t).join(", ")}</p>}
      <FreudSources concepts={[...evaluation.identifiedConcepts, ...evaluation.missedConcepts]} />
      <p className="next-question"><strong>{t("Следующий вопрос")}</strong> {evaluation.nextQuestion}</p>
      {evaluation.teacherReview&&<aside className="teacher-review"><strong>{t("Комментарий преподавателя")}</strong><p>{evaluation.teacherReview.comment}</p>{evaluation.teacherReview.score!==null&&<p>{t("Итоговая оценка")}: {evaluation.teacherReview.score}/100</p>}</aside>}
    </div>
  </section>;
}
