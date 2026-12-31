import {NextResponse} from "next/server";
import bcrypt from "bcryptjs";
import {clientAddress,countAttempt} from "@/lib/attempts";
import {isForeignOrigin} from "@/lib/authGuard";
import {prisma} from "@/lib/prisma";
export async function POST(req:Request){
  if(isForeignOrigin(req))return NextResponse.json({error:"Недопустимый источник запроса"},{status:403});
  if(countAttempt(`register:${clientAddress(req.headers)}`,60*60*1000)>30)return NextResponse.json({error:"Слишком много регистраций с этого адреса. Попробуйте через час."},{status:429});
  let body;
  try{body=await req.json();}catch{return NextResponse.json({error:"Некорректные данные"},{status:400});}
  const email=typeof body?.email==="string"?body.email.trim().toLowerCase():"";
  const password=body?.password;
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||typeof password!=="string"||password.length<8||password.length>128){
    return NextResponse.json({error:"Укажите email и пароль от 8 до 128 символов"},{status:400});
  }
  if(email===(process.env.ADMIN_EMAIL??"admin@aisana.local").toLowerCase()){
    return NextResponse.json({error:"Этот адрес недоступен для регистрации"},{status:400});
  }
  try{
    const user=await prisma.user.create({data:{email,passwordHash:await bcrypt.hash(password,12),role:"student"}});
    return NextResponse.json({id:user.id,email:user.email,role:"student"},{status:201});
  }catch(error){
    if(error&&typeof error==="object"&&"code" in error&&error.code==="P2002")return NextResponse.json({error:"Пользователь с таким email уже существует"},{status:409});
    throw error;
  }
}
