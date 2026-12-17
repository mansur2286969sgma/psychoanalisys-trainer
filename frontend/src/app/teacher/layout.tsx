import {requireAuth} from "@/lib/authGuard";
import {redirect} from "next/navigation";
export default async function TeacherLayout({children}:{children:React.ReactNode}){
  const session=await requireAuth();
  if(!session)redirect("/admin/login");
  if(session.user.role!=="admin")redirect("/dashboard");
  return children;
}
