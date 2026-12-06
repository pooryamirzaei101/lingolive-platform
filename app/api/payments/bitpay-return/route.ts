import {verifyBitpayOrder} from '@/lib/payments';
export async function GET(request:Request){
 const url=new URL(request.url);
 try{await verifyBitpayOrder(url.searchParams.get('order')||'',url.searchParams.get('trans_id')||'',url.searchParams.get('id_get')||'');return Response.redirect(`${url.origin}/premium?payment=success`,303)}catch{return Response.redirect(`${url.origin}/premium?payment=unverified`,303)}
}