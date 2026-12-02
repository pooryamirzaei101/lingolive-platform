import { sameRequestOrigin } from "@/lib/request-origin";
import {validateMediaSections} from '@/lib/media-sections';
import {splitEnglishScript} from "@/lib/plain-script";
import {audioTypes,videoTypes} from "@/lib/podcast-media";
import {validVideoFormat} from "@/lib/thumbnails";
import {parseSrt,parseTimestampedText,validateSegments} from "@/lib/transcript-import";
import {isTranslationLanguage} from "@/lib/languages";
import { getDb, getMediaBucket } from "@/db";
import { videoLessons } from "@/db/schema";
import { isAdmin } from "@/lib/admin";
import { getVideoCategories } from "@/lib/video-categories";
import { youtubeEmbedUrl } from "@/lib/youtube";
import { stagedMedia } from "@/lib/admin-media";

export async function POST(request:Request){
  if(!await isAdmin())return Response.json({error:"Not authorized"},{status:403});
  if(request.headers.get("origin")&&!sameRequestOrigin(request))return Response.json({error:"Invalid origin"},{status:403});
  try{
    const form=await request.formData();
    const title=String(form.get("title")||"").trim().slice(0,160),description=String(form.get("description")||"").trim().slice(0,4000),category=String(form.get("category")||""),contentKind=String(form.get("contentKind")||"video"),level=String(form.get("level")||"Beginner"),format=String(form.get("displayFormat")||"landscape"),file=form.get(contentKind==="podcast"?"podcastMedia":"video"),uploaded=await stagedMedia(String(form.get("uploadKey")||""),contentKind==="podcast"&&String(form.get("mediaKind"))==="audio"?"audio":"video");
    const sections=JSON.stringify(validateMediaSections(form.getAll("sections")));
    const sourceType=String(form.get("sourceType")||"");
    const youtubeSource=sourceType?sourceType==="youtube":contentKind==="youtube";
    const sourceUrl=youtubeSource?youtubeEmbedUrl(String(form.get("sourceUrl")||"")):null;
    if(!["video","speaking","youtube","podcast"].includes(contentKind)||!title||!validVideoFormat(format)||!(await getVideoCategories(contentKind as "video"|"speaking"|"youtube"|"podcast")).some(c=>c.id===category))return Response.json({error:"Add a title and choose a valid section and folder."},{status:400});
    if(youtubeSource&&!sourceUrl)return Response.json({error:"Enter a valid YouTube video or Shorts URL."},{status:400});
    if(!youtubeSource&&!uploaded&&(!(file instanceof File)||!(contentKind==="podcast"?[...audioTypes,...videoTypes]: [...videoTypes] as string[]).includes(file.type)||file.size>90*1024*1024||file.size===0))return Response.json({error:"Choose a supported podcast audio or video file up to 100 MB."},{status:400});
    const language=String(form.get("translationLanguage")||"fa");if(!isTranslationLanguage(language))throw Error("Choose a supported language.");
    let transcript="[]";const mode=String(form.get("transcriptMode")||"manual");
    if(mode==="srt"){
      const english=form.get("englishSrt"),translated=form.get("translationSrt");if(!(english instanceof File)||english.size===0||english.size>10000000)throw Error("Choose an English SRT file up to 10 MB.");
      const rows=parseSrt(await english.text());let translations:ReturnType<typeof parseSrt>=[];
      if(translated instanceof File&&translated.size){if(translated.size>10000000)throw Error("Translation SRT must be up to 10 MB.");translations=parseSrt(await translated.text());if(translations.length!==rows.length||translations.some((r,i)=>Math.abs(r.start-rows[i].start)>.05||Math.abs(r.end-rows[i].end)>.05))throw Error("Translation SRT must match the English sentence count and timestamps.")}
      transcript=JSON.stringify(validateSegments(rows.map((r,i)=>({start:r.start,end:r.end,english:r.text,translations:translations[i]?{[language]:translations[i].text}:{}}))));
    }else if(mode==="manual"){
      const raw=String(form.get("transcriptRows")||"[]");if(raw.length>10_000_000)throw Error("Transcript is too large.");const entered=JSON.parse(raw);const englishText=String(form.get("englishText")||"").trim(),translationText=String(form.get("translationText")||"").trim();
      if(Array.isArray(entered)&&entered.length)transcript=JSON.stringify(validateSegments(entered));
      else if(englishText){
        const timed=/^(?:\[)?(?:\d{1,3}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?/m.test(englishText);
        if(timed){const english=parseTimestampedText(englishText),translated=translationText?parseTimestampedText(translationText):[];if(translated.length&&(translated.length!==english.length||translated.some((row,i)=>Math.abs(row.start-english[i].start)>.06)))throw Error("The pasted translation must match the English timestamps and passage count.");transcript=JSON.stringify(validateSegments(english.map((row,i)=>({start:row.start,end:row.end,english:row.text,translations:translated[i]?{[language]:translated[i].text}:{}}))))}
        else {const english=contentKind==="podcast"?splitEnglishScript(englishText):englishText.split(/\n+/).map(s=>s.trim()).filter(Boolean),translated=translationText.split(/\n+/).map(s=>s.trim()).filter(Boolean);if(translated.length&&translated.length!==english.length)throw Error("Use one sentence per line with matching English and translation lines.");transcript=JSON.stringify(validateSegments(english.map((text,i)=>({start:i*3,end:(i+1)*3,english:text,translations:translated[i]?{[language]:translated[i]}:{}}))))}
      }
    }else if(mode!=="api"&&mode!=="captions")throw Error("Choose manual text, SRT, or API generation.");
    const preparedRaw=String(form.get("preparedTranslations")||"{}");
    if(preparedRaw.length>10_000_000)throw Error("Prepared translations are too large.");
    let preparedTranslations:unknown;
    try{preparedTranslations=JSON.parse(preparedRaw)}catch{throw Error("Prepared translations are invalid.")}
    if(!preparedTranslations||typeof preparedTranslations!=="object"||Array.isArray(preparedTranslations))throw Error("Prepared translations are invalid.");
    const preparedEntries=Object.entries(preparedTranslations as Record<string,unknown>);
    if(preparedEntries.length){
      const rows=validateSegments(JSON.parse(transcript));
      if(!rows.length)throw Error("Prepare the English transcript before saving translations.");
      for(const [preparedLanguage,values] of preparedEntries){
        if(!isTranslationLanguage(preparedLanguage)||!Array.isArray(values)||values.length!==rows.length||values.some(value=>typeof value!=="string"||!value.trim()))throw Error("Every saved translation must match the English sentence count and timestamps.");
        values.forEach((value,index)=>{rows[index].translations[preparedLanguage]=(value as string).trim()});
      }
      transcript=JSON.stringify(validateSegments(rows));
    }
    const id=crypto.randomUUID(),key=youtubeSource?"":(uploaded?.key||(file instanceof File?`video-lessons/${id}/${file.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(0,80)}`:""));
    if(key&&!uploaded&&file instanceof File)await getMediaBucket().put(key,file.stream(),{httpMetadata:{contentType:file.type}});
    try{await getDb().insert(videoLessons).values({id,title,description,category,contentKind,sections,level,transcript,mediaKey:key,mimeType:uploaded?.mimeType||(key&&file instanceof File?file.type:"text/html"),sourceUrl,displayFormat:format,createdAt:Date.now()})}catch(error){if(key)await getMediaBucket().delete(key);throw error}
    return Response.json({id,status:"draft"},{status:201});
  }catch(e){return Response.json({error:e instanceof Error?e.message:"The upload could not be saved. Please try again."},{status:400})}
}
