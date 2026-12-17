import {backendProxy} from "@/lib/backendProxy";
export async function GET(request:Request){return backendProxy(request,["cases"]);}
export async function POST(request:Request){return backendProxy(request,["cases"]);}
