import {handleCommentAdmin} from './comment-admin.mjs';
export default { async fetch(request, env) {
  const url = new URL(request.url);
  if (!['GET', 'POST', 'OPTIONS'].includes(request.method)) return new Response('Method not allowed', {status:405});
  if (url.pathname === '/admin/session' || url.pathname === '/admin/comments') return handleCommentAdmin(request,env);
  if (url.pathname === '/') return env.TWIKOO.fetch(request);
  if (url.pathname === '/stats') {
    const headers=new Headers(request.headers);
    headers.delete('X-Gitblog-Visitor');
    const ip=request.headers.get('CF-Connecting-IP');
    if(ip)headers.set('X-Gitblog-Visitor',ip);
    return env.STATS.fetch(new Request(request,{headers}));
  }
  return new Response('Not found', {status:404});
} };
