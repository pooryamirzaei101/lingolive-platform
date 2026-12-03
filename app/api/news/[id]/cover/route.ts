import {eq} from "drizzle-orm";
import {getDb,getMediaBucket} from "@/db";
import {newsPosts} from "@/db/schema";
import {isAdmin} from "@/lib/admin";
import {mediaResponse} from "@/lib/media-response";
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){try{const {id}=await params,post=await getDb().select().from(newsPosts).where(eq(newsPosts.id,id)).get(),key=post?.coverImageUrl.startsWith("news-cover:")?post.coverImageUrl.slice(11):"";if(!post||!key||(post.status!=="published"&&!await isAdmin()))return new Response("Not found",{status:404});const metadata=await getMediaBucket().head(key),mime=metadata?.httpMetadata?.contentType||"image/jpeg";return mediaResponse(getMediaBucket(),key,mime,request,{cacheControl:"public, max-age=86400"})}catch{return new Response("Cover image unavailable",{status:503})}}
