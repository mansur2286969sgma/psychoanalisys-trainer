import {backendProxy} from "@/lib/backendProxy";
async function handler(request:Request,{params}:{params:Promise<{path:string[]}>}){
  return backendProxy(request,(await params).path);
}
export {handler as GET,handler as POST,handler as PUT,handler as DELETE};
