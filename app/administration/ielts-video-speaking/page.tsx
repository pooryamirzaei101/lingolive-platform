import {IeltsAdminPage} from '@/components/ielts-admin-page';
export const dynamic='force-dynamic';
export default async function Page({searchParams}:{searchParams:Promise<{tab?:string}>}){return <IeltsAdminPage searchParams={searchParams}/>}
