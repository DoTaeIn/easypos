// Next can normalize req.url to localhost even when a LAN client uses the server IP.
// Compare against the actual Host header; browsers cannot forge it in cross-origin fetches.
export function hasSameOrigin(req: Request): boolean {
 const origin=req.headers.get('origin');const host=req.headers.get('host');
 if(!origin || !host)return false;
 try {const url=new URL(origin);return ['http:','https:'].includes(url.protocol) && url.host===host && url.origin===origin;}
 catch{return false;}
}
