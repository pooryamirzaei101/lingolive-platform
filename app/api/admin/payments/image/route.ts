import {sameRequestOrigin} from '@/lib/request-origin';
import {isAdmin} from '@/lib/admin';
import {getMediaBucket} from '@/db';
const slots=new Set(['iranCardImage','internationalVisaImage','internationalMastercardImage']);
const types=new Set(['image/jpeg','image/png','image/webp']);
export async function POST(request:Request){
 if(!await isAdmin())return Response.json({error:'Administrator access required.'},{status:403});
 if(!sameRequestOrigin(request))return Response.json({error:'Invalid request origin.'},{status:403});
 try{const form=await request.formData(),slot=String(form.get('slot')||''),image=form.get('image');
  if(!slots.has(slot)||!(image instanceof File)||!image.size||image.size>20*1024*1024||!types.has(image.type))return Response.json({error:'Choose a JPEG, PNG, or WebP image up to 20 MB.'},{status:400});
  const prefix=slot==='iranCardImage'?'iran':slot==='internationalVisaImage'?'visa':'mastercard',key=`payment-cards/${prefix}/${crypto.randomUUID()}`;
  await getMediaBucket().put(key,image.stream(),{httpMetadata:{contentType:image.type}});
  return Response.json({key,message:'Image uploaded. Save this payment method to publish it.'});
 }catch{return Response.json({error:'Could not upload the payment image.'},{status:500})}
}