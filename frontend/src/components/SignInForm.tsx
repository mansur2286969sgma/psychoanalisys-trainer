"use client";
import {useState} from "react";
import {signIn} from "next-auth/react";
import {useRouter} from "next/navigation";
import Link from "next/link";
import {useLocale} from "@/lib/locale";
export default function SignInForm({admin=false,demo=false}:{admin?:boolean;demo?:boolean}){
  const {t}=useLocale();const router=useRouter();
  const [login,setLogin]=useState("");const [password,setPassword]=useState("");const [error,setError]=useState("");const [busy,setBusy]=useState(false);
  async function submit(event:React.FormEvent){
    event.preventDefault();setBusy(true);setError("");
    try{
      const result=await signIn("credentials",{email:login,password,admin:String(admin),redirect:false});
      if(!result||result.error){setError(t("Неверный логин или пароль"));return;}
      router.replace(admin?"/teacher/dashboard":"/dashboard");router.refresh();
    }catch{setError(t("Не удалось войти. Попробуйте ещё раз."));}finally{setBusy(false);}
  }
  return <div className="auth-card"><p className="eyebrow">{t(admin?"АДМИНИСТРАТОР":"СТУДЕНТ")}</p><h1>{t(admin?"Вход администратора":"Вход")}</h1><p>{t(admin?"Панель управления доступна только администратору.":"Войдите, чтобы решать кейсы и сохранять свой прогресс.")}</p>
    <form onSubmit={submit}><label>{admin?t("Логин"):"Email"}<input type={admin?"text":"email"} autoComplete="username" value={login} onChange={event=>setLogin(event.target.value)} required maxLength={254}/></label>
    <label>{t("Пароль")}<input type="password" autoComplete="current-password" value={password} onChange={event=>setPassword(event.target.value)} required maxLength={128}/></label>
    {error&&<p className="error-panel" role="alert">{error}</p>}<button className="button-primary" disabled={busy} type="submit">{t(busy?"Входим…":"Войти")}</button></form>
    {demo&&!admin&&<button className="button-primary demo-button" type="button" disabled={busy} onClick={()=>{setBusy(true);signIn("demo",{callbackUrl:"/dashboard"});}}>{t("Попробовать без регистрации")}</button>}
    <button className="button-secondary" type="button" disabled={busy} onClick={()=>signIn("google",{callbackUrl:admin?"/teacher/dashboard":"/dashboard"})}>{t("Войти через Google")}</button>
    <div className="auth-links">{admin?<Link href="/login">{t("Вход студента")}</Link>:<><Link href="/register">{t("Регистрация студента")}</Link><Link href="/admin/login">{t("Вход администратора")}</Link></>}</div>
  </div>;
}
