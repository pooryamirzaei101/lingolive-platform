import {eq} from 'drizzle-orm';
import {getChatGPTUser} from '@/app/chatgpt-auth';
import {getDb} from '@/db';
import {learnerPreferences} from '@/db/schema';
import {isTranslationLanguage} from '@/lib/languages';
import {sameRequestOrigin} from '@/lib/request-origin';
export async function GET(){const user=await getChatGPTUser();if(!user)return Response.json({error:'Sign in to choose a translation language and save words.'},{status:401});const row=await getDb().select({language:learnerPreferences.translationLanguage}).from(learnerPreferences).where(eq(learnerPreferences.userId,user.userId)).get();return Response.json({language:isTranslationLanguage(row?.language)?row.language:'fa'},{headers:{'Cache-Control':'no-store'}})}
export async function POST(request:Request){const user=await getChatGPTUser();if(!user)return Response.json({error:'Sign in to choose a translation language and save words.'},{status:401});if(!sameRequestOrigin(request))return Response.json({error:'Invalid request origin.'},{status:403});try{const body=await request.json() as {language?:unknown};if(!isTranslationLanguage(body.language))return Response.json({error:'Choose a supported language.'},{status:400});const db=getDb();await db.insert(learnerPreferences).values({userId:user.userId,translationLanguage:body.language}).onConflictDoUpdate({target:learnerPreferences.userId,set:{translationLanguage:body.language}});return Response.json({language:body.language})}catch{return Response.json({error:'Could not save the language.'},{status:500})}}
