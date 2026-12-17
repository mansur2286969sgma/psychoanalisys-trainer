import nextEnv from '@next/env';
import bcrypt from 'bcryptjs';
import {PrismaClient} from '@prisma/client';
nextEnv.loadEnvConfig(process.cwd());
const email=(process.env.ADMIN_EMAIL??'admin@aisana.local').toLowerCase();
const password=process.env.ADMIN_PASSWORD;
if(!password||password.length<12||password.length>128)throw new Error('Set ADMIN_PASSWORD with 12–128 characters in .env.local');
process.env.DATABASE_URL=process.env.SQLITE_DATABASE_URL?.trim()||'file:./dev.db';
const prisma=new PrismaClient();
try{
  const existing=await prisma.user.findUnique({where:{email}});
  if(existing){
    if(existing.role!=='admin')throw new Error('This email is already assigned to a non-admin account');
    if(process.argv.includes('--reset-password'))await prisma.user.update({where:{email},data:{passwordHash:await bcrypt.hash(password,12)}});
    console.log('Administrator account already exists.');
  }else{
    await prisma.user.create({data:{email,passwordHash:await bcrypt.hash(password,12),role:'admin'}});
    console.log('Administrator account created. Credentials are in your local configuration.');
  }
}finally{await prisma.$disconnect();}
