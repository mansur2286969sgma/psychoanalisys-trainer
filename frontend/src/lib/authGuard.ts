import {auth} from "@/auth";
export async function requireAuth(){
  const session=await auth();
  return session?.user.id?session:null;
}
export async function requireTeacher(){
  const session=await requireAuth();
  return session?.user.role==="admin"||session?.user.role==="teacher"?session:null;
}
