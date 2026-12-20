import {auth} from "@/auth";
export async function requireAuth(){
  const session=await auth();
  return session?.user.id?session:null;
}
export async function requireTeacher(){
  const session=await requireAuth();
  return session?.user.role==="admin"||session?.user.role==="teacher"?session:null;
}
/** Запрос, изменяющий данные, пришёл с чужого сайта (защита от CSRF). */
export function isForeignOrigin(request:Request){
  const origin=request.headers.get("origin");
  const forwardedHost=request.headers.get("x-forwarded-host")??request.headers.get("host");
  const forwardedProto=request.headers.get("x-forwarded-proto")?.split(",")[0].trim()??new URL(request.url).protocol.replace(":","");
  const expectedOrigin=forwardedHost?`${forwardedProto}://${forwardedHost}`:new URL(request.url).origin;
  return !["GET","HEAD"].includes(request.method)&&Boolean(origin)&&origin!==expectedOrigin;
}
