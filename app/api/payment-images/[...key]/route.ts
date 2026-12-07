import {getMediaBucket} from '@/db';
import {mediaResponse} from '@/lib/media-response';
import {getChatGPTUser} from '@/app/chatgpt-auth';
const valid=/^payment-cards\/(iran|visa|mastercard)\/[0-9a-f-]{36}$/i;
export async function GET(request:Request,{params}:{params:Promise<{key:string[]}>}){if(!await getChatGPTUser())return new Response('Sign in required',{status:401});const {key}=await params,value=key.join('/');if(!valid.test(value))return new Response('Not found',{status:404});const head=await getMediaBucket().head(value);if(!head)return new Response('Not found',{status:404});return mediaResponse(getMediaBucket(),value,head.httpMetadata?.contentType||'image/jpeg',request,{cacheControl:'private, no-store'})}