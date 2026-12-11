async function jsonResponse(response:Response){const text=await response.text();try{return JSON.parse(text)}catch{throw new Error(`Server returned ${response.status} ${response.statusText}, not JSON.`)}}
import {audioUploadMime,podcastMime} from "@/lib/podcast-media";
export async function uploadAdminMedia(file:File,kind:"audio"|"video"|"document"|"image",progress:(message:string)=>void){
  if(!file.size||file.size>(kind==="image"?8_000_000:100_000_000))throw new Error(kind==="image"?"Choose an image up to 8 MB.":"Choose a file up to 100 MB.");
  if(kind==="document"&&(!file.name.toLowerCase().endsWith(".pdf")||(file.type&&file.type!=="application/pdf")))throw new Error("Choose a PDF file up to 100 MB.");
  const start=await fetch("/api/admin/media-uploads",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind,mimeType:kind==="document"&&file.name.toLowerCase().endsWith(".pdf")?"application/pdf":kind==="audio"?audioUploadMime(file):podcastMime(file)||file.type,size:file.size})});
  const session=await jsonResponse(start) as {error?:string;key?:string;uploadId?:string;partSize?:number};
  if(!start.ok||!session.key||!session.uploadId||!session.partSize)throw new Error(session.error||"Could not start upload.");
  const partSize=session.partSize;
  const params=new URLSearchParams({key:session.key,uploadId:session.uploadId});
  try{
    const parts:{partNumber:number;etag:string}[]=[];
    const total=Math.ceil(file.size/partSize);
    let next=0,completed=0,failed=false;
    async function worker(){try{while(!failed&&next<total){
      const index=next++;
      const piece=file.slice(index*partSize,Math.min(file.size,(index+1)*partSize));
      const result=await fetch(`/api/admin/media-uploads?${params}&partNumber=${index+1}`,{method:"PUT",body:piece});
      const data=await jsonResponse(result) as {error?:string;partNumber?:number;etag?:string};
      if(!result.ok||!data.etag)throw new Error(data.error||`Part ${index+1} failed.`);
      parts.push({partNumber:index+1,etag:data.etag});
      completed++;
      progress(`Uploaded ${completed} of ${total} partsâ€¦ Keep this page open.`);
    }}catch(error){failed=true;throw error}}
    // Let every in-flight part settle before removing the upload session.
    const results=await Promise.allSettled(Array.from({length:Math.min(3,total)},()=>worker()));
    const failure=results.find(result=>result.status==="rejected");
    if(failure?.status==="rejected")throw failure.reason;
    parts.sort((a,b)=>a.partNumber-b.partNumber);
    progress("Finishing uploadâ€¦");
    const complete=await fetch(`/api/admin/media-uploads?${params}&action=complete`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({parts})});
    const done=await jsonResponse(complete) as {error?:string;key?:string};
    if(!complete.ok||!done.key)throw new Error(done.error||"Could not finish upload.");
    return done.key;
  }catch(error){await fetch(`/api/admin/media-uploads?${params}&action=abort`,{method:"DELETE"}).catch(()=>{});throw error}
}
export async function discardAdminMedia(key:string){await fetch(`/api/admin/media-uploads?${new URLSearchParams({key})}`,{method:"DELETE"}).catch(()=>{})}
export async function prepareAdminMedia(form:HTMLFormElement,field:"video"|"audio",progress:(message:string)=>void){
  const body=new FormData(form),file=body.get(field);
  let key:string|null=null;
  if(file instanceof File&&file.size){key=await uploadAdminMedia(file,field==="video"?"video":"audio",progress);body.set("uploadKey",key)}
  body.delete(field);
  return {body,key};
}

