import { NextResponse } from "next/server";
import { backendProxy } from "@/lib/backendProxy";
import { requireTeacher } from "@/lib/authGuard";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const session = await requireTeacher();
  if (!session) {
    return NextResponse.json({ error: "Доступ только для преподавателей" }, { status: 403 });
  }

  const current=await backendProxy(new Request(req.url,{headers:req.headers}),["cases",id]);
  if(!current.ok)return current;
  const item=await current.json();
  const headers=new Headers(req.headers);
  headers.set("Content-Type","application/json");
  return backendProxy(new Request(req.url,{method:"PUT",headers,body:JSON.stringify({isPublished:!item.isPublished})}),["cases",id]);
}
