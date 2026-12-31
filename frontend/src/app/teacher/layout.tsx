import {requireAuth,requireTeacher} from "@/lib/authGuard";
import {redirect} from "next/navigation";
export default async function TeacherLayout({children}:{children:React.ReactNode}){
  if(!await requireAuth())redirect("/admin/login");
  if(!await requireTeacher())redirect("/dashboard");
  return children;
}
