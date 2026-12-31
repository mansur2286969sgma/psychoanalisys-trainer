// Run against the local frontend + backend: npm run test:auth
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import nextEnv from '@next/env';
import {PrismaClient} from '@prisma/client';
nextEnv.loadEnvConfig(process.cwd());
process.env.DATABASE_URL=process.env.SQLITE_DATABASE_URL||'file:./dev.db';
const prisma=new PrismaClient();
const base='http://localhost:3000';
function client(){
  const cookies=new Map();
  return async(path,options={})=>{
    const headers=new Headers(options.headers);
    headers.set('cookie',[...cookies].map(([k,v])=>`${k}=${v}`).join('; '));
    const response=await fetch(`${base}${path}`,{...options,headers,redirect:'manual'});
    for(const cookie of response.headers.getSetCookie()){
      const pair=cookie.split(';')[0];const index=pair.indexOf('=');
      cookies.set(pair.slice(0,index),pair.slice(index+1));
    }
    return response;
  };
}
async function login(request,email,password,admin){
  const {csrfToken}=await (await request('/api/auth/csrf')).json();
  await request('/api/auth/callback/credentials',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','X-Auth-Return-Redirect':'1'},body:new URLSearchParams({csrfToken,email,password,admin:String(admin),callbackUrl:base})});
  return (await request('/api/auth/session')).json();
}
const email=`auth-qa-${randomBytes(8).toString('hex')}@example.test`;
const password=randomBytes(18).toString('base64url');
let createdId;
try{
  const guest=client();
  assert.equal((await guest('/api/backend/cases',{headers:{'X-Role':'teacher'}})).status,401);
  const protectedPage=await guest('/teacher/cases/new');
  assert.equal(protectedPage.status,307);
  assert.ok(protectedPage.headers.get('location').includes('/admin/login'));
  const direct=await fetch('http://127.0.0.1:8081/api/cases',{headers:{'X-Role':'teacher'}});
  assert.equal(direct.status,401);
  const registration=await guest('/api/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,role:'admin'})});
  assert.equal(registration.status,201);
  const registered=await registration.json();createdId=registered.id;
  assert.equal(registered.role,'student');
  assert.equal((await guest('/api/register',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://not-this-site.example'},body:JSON.stringify({email:`x-${email}`,password})})).status,403);
  const student=client();
  assert.equal((await login(student,email,password,false)).user.role,'student');
  assert.equal((await student('/api/backend/cases')).status,200);
  assert.equal((await student('/api/backend/cases',{method:'POST',headers:{'Content-Type':'application/json','X-Role':'teacher'},body:'{}'})).status,403);
  const history=await student('/api/backend/answers/mine',{headers:{'X-Student-Id':'demo-student','X-Role':'teacher'}});
  assert.deepEqual(await history.json(),[]);
  const deniedPage=await student('/teacher/dashboard');
  assert.equal(deniedPage.status,307);
  assert.ok(deniedPage.headers.get('location').includes('/dashboard'));
  assert.ok(!(await login(client(),email,password,true))?.user);
  // Роль «преподаватель» открывает те же страницы, что и администратор.
  await prisma.user.update({where:{id:createdId},data:{role:'teacher'}});
  assert.equal((await student('/teacher/dashboard')).status,200);
  await prisma.user.update({where:{id:createdId},data:{role:'student'}});
  // Перебор пароля: после десяти ошибок не проходит даже верный пароль.
  const guesser=client();
  for(let i=0;i<10;i++)assert.ok(!(await login(guesser,email,'wrong-password',false))?.user);
  assert.ok(!(await login(guesser,email,password,false))?.user);
  const admin=client();
  const session=await login(admin,process.env.ADMIN_LOGIN||'admin',process.env.ADMIN_PASSWORD,true);
  assert.equal(session.user.role,'admin');
  assert.equal((await admin('/teacher/dashboard')).status,200);
  const health=await (await admin('/api/backend/health')).json();
  assert.match(health.version,/^\d+\.\d+\.\d+/);
  assert.equal((await admin('/api/backend/cases',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://not-this-site.example'},body:'{}'})).status,403);
  assert.ok(!(await login(client(),process.env.ADMIN_EMAIL||'admin@aisana.local',process.env.ADMIN_PASSWORD,false))?.user);
  console.log('PASS: registration is student-only; guest/spoofed access denied; student isolation; separate admin login; authenticated backend; CSRF origin check.');
}finally{
  if(createdId)await prisma.user.delete({where:{id:createdId}});
  await prisma.$disconnect();
}
