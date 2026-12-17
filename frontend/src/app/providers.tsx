"use client";
import { SessionProvider, useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { readAdminViewRole, type ViewRole } from "@/lib/viewRole";
export function useActiveRole() {
  const {data:session,status}=useSession();
  const isAdmin=session?.user.role==="admin"||session?.user.role==="teacher";
  const [viewRole,setViewRoleState]=useState<ViewRole>(()=>readAdminViewRole());
  useEffect(()=>{
    const sync=()=>setViewRoleState(readAdminViewRole());
    window.addEventListener("storage",sync);
    return ()=>window.removeEventListener("storage",sync);
  },[]);
  function setViewRole(next:ViewRole){
    if(!isAdmin)return;
    window.localStorage.setItem("aisana-admin-view-role",next);
    setViewRoleState(next);
  }
  return {role:isAdmin?viewRole:"student",setViewRole,isAdmin,status};
}
export default function Providers({children}:{children:React.ReactNode}) {
  return <SessionProvider>{children}</SessionProvider>;
}
