import {sameRequestOrigin} from "@/lib/request-origin";
import {isTranslationLanguage} from "@/lib/languages";
import {integrationConfig,translateTexts} from "@/lib/media-integrations";

export async function POST(request:Request){
 if(!sameRequestOrigin(request))return Response.json({error:"Invalid request origin."},{status:403});
 try{
  const body=await request.json() as {texts?:unknown;language?:unknown};
  const texts=Array.isArray(body.texts)?body.texts.filter((text):text is string=>typeof text==="string").map(text=>text.replace(/\r/g,"").trim()).filter(Boolean):[];
  if(!texts.length||texts.length>40||texts.some(text=>text.length>4000)||texts.reduce((total,text)=>total+text.length,0)>4000)return Response.json({error:"Send up to 40 page text items and 4000 characters per request."},{status:400});
  if(!isTranslationLanguage(body.language))return Response.json({error:"Choose a supported language."},{status:400});
  if(body.language==="en")return Response.json({language:body.language,translations:texts});
  const config=await integrationConfig();
  if(!config.enabled)throw Error("Translation is not available yet. The administrator must connect and enable Langbly.");
  const translations=await translateTexts(texts,body.language,config);
  return Response.json({language:body.language,translations},{headers:{"Cache-Control":"no-store"}});
 }catch(error){return Response.json({error:error instanceof Error?error.message:"Translation is temporarily unavailable."},{status:503})}
}