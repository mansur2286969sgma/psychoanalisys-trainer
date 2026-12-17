import {backendProxy} from "@/lib/backendProxy";
export async function GET(request:Request){return backendProxy(request,["concepts"]);}
