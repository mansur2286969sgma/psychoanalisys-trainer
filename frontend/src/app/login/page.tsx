import { connection } from "next/server";
import SignInForm from "@/components/SignInForm";
// connection(): DEMO_ENABLED читается при запросе, а не при сборке — демо включается без пересборки.
export default async function LoginPage(){await connection();return <SignInForm demo={process.env.DEMO_ENABLED==="true"}/>;}
