import {requireAuth} from "@/lib/authGuard";
import {redirect} from "next/navigation";
export default async function ProtectedLayout({children}:{children:React.ReactNode}){
  if(!await requireAuth())redirect("/login");
  return children;
}
