import { customerPreview } from '@/app/lib/customer-preview';
export const dynamic='force-dynamic';
export default function Page({searchParams}:{searchParams?:{table?:string}}){return customerPreview(searchParams?.table,false);}
