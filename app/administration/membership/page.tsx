import Link from 'next/link';
import {isAdmin} from '@/lib/admin';
import {MembershipAdmin} from '@/components/membership-admin';
export const dynamic='force-dynamic';
export default async function PaymentAdmin(){if(!await isAdmin())return <section className="section shell"><h1>Administrator access required</h1><Link href="/">Go home</Link></section>;return <section className="section shell admin-page"><Link href="/administration" className="folder-back">← Administration</Link><span className="section-eyebrow">MEMBERSHIP & PAYMENTS</span><h1>Payments and Premium users.</h1><p>Manage prices and payment options here. After a receipt-based payment is verified, <Link href="/administration/users">open Users</Link> to add the learner or grant Premium access.</p><MembershipAdmin/></section>}
