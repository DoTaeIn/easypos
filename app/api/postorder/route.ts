import { NextResponse } from 'next/server';
const retired = () => NextResponse.json({error:'이전 API는 종료되었습니다. /api/pos를 이용하세요.'},{status:410});
export { retired as GET, retired as POST, retired as PATCH };
