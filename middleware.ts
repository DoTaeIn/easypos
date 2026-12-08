import { NextRequest, NextResponse } from 'next/server';
export function middleware(req:NextRequest){
 const p=req.nextUrl.pathname;
 const publicPaths=['/device','/tablet','/qr','/api/device/pair','/api/customer','/api/customer/events','/login','/api/staff/session'];
 if(publicPaths.includes(p))return NextResponse.next();
 // Full authentication and current role checks run in Node at every protected page/API.
 if(req.cookies.get('easypos_staff')?.value||req.headers.get('authorization')?.startsWith('Basic '))return NextResponse.next();
 if(!p.startsWith('/api/')&&req.headers.get('accept')?.includes('text/html')){const target=new URL('/login',req.url);target.searchParams.set('next',p+req.nextUrl.search);return NextResponse.redirect(target);}
 return NextResponse.json({error:'직원 로그인이 필요합니다.'},{status:401,headers:{'Cache-Control':'no-store'}});
}
export const config={matcher:['/((?!_next/static|_next/image|favicon.ico).*)']};
