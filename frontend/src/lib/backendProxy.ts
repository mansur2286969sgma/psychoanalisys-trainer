import {requireAuth} from "./authGuard";
import {resolveViewRole} from "./viewRole";

export async function backendProxy(request:Request,path:string[]) {
  const session=await requireAuth();
  if(!session)return Response.json({error:"Войдите в аккаунт"},{status:401});
  if(!["health","concepts","cases","answers","progress","admin","analytics"].includes(path[0])||path.some(segment=>segment==="."||segment===".."||segment.includes("/")||segment.includes("\\"))){
    return Response.json({error:"Маршрут не найден"},{status:404});
  }
  const origin=request.headers.get("origin");
  const forwardedHost=request.headers.get("x-forwarded-host")??request.headers.get("host");
  const forwardedProto=request.headers.get("x-forwarded-proto")?.split(",")[0].trim()??new URL(request.url).protocol.replace(":","");
  const expectedOrigin=forwardedHost?`${forwardedProto}://${forwardedHost}`:new URL(request.url).origin;
  if(!["GET","HEAD"].includes(request.method)&&origin&&origin!==expectedOrigin)return Response.json({error:"Недопустимый источник запроса"},{status:403});
  const studentAnswer=request.method==="POST"&&path.length===3&&path[0]==="cases"&&path[2]==="answers";
  const studentGeneration=request.method==="POST"&&path.length===2&&path[0]==="cases"&&path[1]==="practice";
  const studentPatientChat=request.method==="POST"&&path[0]==="cases"&&((path.length===3&&path[2]==="patient-chat")||(path.length===4&&path[2]==="patient-chat"&&path[3]==="reset"));
  const studentHint=request.method==="POST"&&path.length===3&&path[0]==="cases"&&path[2]==="hint";
  const isStaff = session.user.role === "admin" || session.user.role === "teacher";
  if(!isStaff&&!["GET","HEAD"].includes(request.method)&&!studentAnswer&&!studentGeneration&&!studentPatientChat&&!studentHint)return Response.json({error:"Доступ только для администратора"},{status:403});
  const secret=process.env.BACKEND_SERVICE_TOKEN;
  if(!secret)return Response.json({error:"Сервер не настроен"},{status:503});
  const requestedViewRole=request.headers.get("x-view-role");
  const viewRole=resolveViewRole(session.user.role,requestedViewRole);
  const isSuperAdmin = session.user.role === "admin" && session.user.authProvider === "google";
  const headers=new Headers({
    Authorization:`Bearer ${secret}`,
    "X-Role":viewRole,
    "X-Super-Admin":isSuperAdmin?"true":"false",
    "X-Student-Id":viewRole==="student"&&isStaff?`${session.user.id}:preview-student`:session.user.id,
    "X-Student-Name":encodeURIComponent(session.user.name??""),
    "X-Student-Email":encodeURIComponent(session.user.email??""),
  });
  const language=request.headers.get("x-language");
  headers.set("X-Language",language==="en"||language==="kk"?language:"ru");
  if(request.headers.get("content-type"))headers.set("Content-Type",request.headers.get("content-type")!);
  const root=(process.env.BACKEND_API_URL??"http://127.0.0.1:8081/api").replace(/\/$/,"");
  try{
    const isSlowAi=(request.method==="POST"&&path[0]==="cases"&&(["practice","generate"].includes(path[1])||["patient-chat","answers","hint"].includes(path[2])))||path[3]==="supervision";
    const result=await fetch(`${root}/${path.map(encodeURIComponent).join("/")}${new URL(request.url).search}`,{method:request.method,headers,cache:"no-store",body:["GET","HEAD"].includes(request.method)?undefined:await request.text(),signal:AbortSignal.timeout(isSlowAi?330000:30000)});
    return new Response(result.body,{status:result.status,headers:{"Content-Type":result.headers.get("content-type")??"application/json","Cache-Control":"no-store"}});
  }catch{return Response.json({error:"Backend недоступен. Запустите Rust API."},{status:502});}
}
