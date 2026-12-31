// GitBlog notification wrapper. Keep provider credential in a Worker secret,
// never in Twikoo's admin config or public response. Moderation remains upstream.
const SENDER = '小红鸡博客 <reply@notify.gitpull.cn>';
const BLOG = 'https://gitpull.cn';
const safeId = v => typeof v === 'string' && /^[a-f0-9]{32}$/i.test(v);
const safeMail = v => typeof v === 'string' && v.length <= 254 && /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9.-]*[A-Z0-9])?\.[A-Z]{2,63}$/i.test(v);
const validTerm = v => typeof v === 'string' && /^(?:[0-9]{8}|[a-z0-9][a-z0-9-]{0,119})$/i.test(v);
function canonicalLink(term) {
  if (!validTerm(term)) return null;
  // Explicit canonical article/guestbook/tool paths; never use user-supplied href.
  if (term === 'gitblog-notes-feed') return BLOG + '/notes.html';
  if (term.startsWith('tool-')) return BLOG + '/tools/' + encodeURIComponent(term) + '.html';
  return BLOG + '/post/' + encodeURIComponent(term) + '/';
}
async function ensureNoticeSchema(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS gitblog_reply_notifications (
    reply_id TEXT PRIMARY KEY, parent_id TEXT NOT NULL, state TEXT NOT NULL, created INTEGER NOT NULL,
    updated INTEGER NOT NULL, provider_id TEXT
  )`).run();
}
// send only when both child/parent plus top-level thread are published, never
// from pending spam. A unique claim ensures a moderation retry isn't a duplicate.
export async function sendEligibleReply(db, key, id, fetcher = fetch) {
  if (!key || !safeId(id)) return { status: 'disabled' };
  await ensureNoticeSchema(db);
  const row = await db.prepare(`SELECT c._id AS reply_id,c.url AS term,p.mail AS recipient,p._id AS parent_id,
     c.mail AS reply_mail
     FROM comment c JOIN comment p ON p._id=c.pid
     JOIN comment r ON r._id=c.rid
     WHERE c._id=? AND c.isSpam=0 AND p.isSpam=0 AND r.isSpam=0
       AND c.url=p.url AND c.url=r.url AND p._id<>c._id
       AND (p.rid=c.rid OR p._id=c.rid) AND p.mail<>''
       AND COALESCE(json_extract(p.extra,'$.gitblogReplyOptIn'),0)=1`).bind(id).first();
  if (!row || !safeMail(row.recipient) || row.recipient.toLowerCase()===String(row.reply_mail||'').toLowerCase()) return {status:'ineligible'};
  const link=canonicalLink(row.term);
  if (!link) return {status:'ineligible'};
  return deliver(db,key,fetcher,{
    id, group:row.parent_id, limit:5, token:'gitblog-reply/'+id, to:row.recipient,
    subject:'小红鸡博客：你的评论收到新回复',
    text:'你在小红鸡博客的评论收到了一条新回复。点击以下文章地址查看：'+link+'\n此邮件由填写邮箱并选择回复通知的评论自动触发，不用于营销。'
  });
}

// Only the stored moderation decision counts. Never echo a visitor's text,
// address, title, link or drawing in an email to the owner.
export async function notifySubmission(env,id,fetcher=fetch) {
  const {DB:db,RESEND_API_KEY:key,MODERATION_EMAIL:owner}=env;
  if (!key || !safeId(id)) return {status:'disabled'};
  // Twikoo's post-submit spam check can update the timestamp immediately.
  const row=await db.prepare('SELECT url,pid,isSpam,master,created FROM comment WHERE _id=?').bind(id).first();
  if (!row) return {status:'ineligible'};
  if (row.isSpam===0) return row.pid ? sendEligibleReply(db,key,id,fetcher) : {status:'ineligible'};
  if (row.isSpam!==1 || row.master) return {status:'ineligible'};
  if (!safeMail(owner)) return {status:'disabled'};
  const label=row.pid?'评论回复':row.url==='/studio/wall'?'手写便签':
    row.url==='gitblog-notes-feed'?'访客留言':row.url?.startsWith('tool-')?'工具页评论':'文章评论';
  const time=new Date(row.created+8*3600000).toISOString().slice(0,16).replace('T',' ');
  await ensureNoticeSchema(db);
  return deliver(db,key,fetcher,{
    id:'review-'+id, group:'moderation', limit:45, token:'gitblog-review/'+id, to:owner,
    subject:'小红鸡博客 · 有一条'+label+'待审核',
    text:'北京时间 '+time+'，收到一条新的'+label+'。\n\n登录博客后台，在「待审核」列表中查看并处理。\n'+BLOG+'/admin/comments.html'
  });
}

async function deliver(db,key,fetcher,{id,group,limit,token,to,subject,text}) {
  const now=Date.now();
  // The same atomic claim caps total sends while reserving room for replies.
  const since=now-86400000;
  const claim=await db.prepare(`INSERT OR IGNORE INTO gitblog_reply_notifications(reply_id,parent_id,state,created,updated)
    SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM gitblog_reply_notifications WHERE created>=?)<90
    AND (SELECT count(*) FROM gitblog_reply_notifications WHERE parent_id=? AND created>=?)<?`)
    .bind(id,group,'claimed',now,now,since,group,since,limit).run();
  if (claim.meta?.changes!==1) return {status:'duplicate'};
  // Only minimal notification, no comment bodies, nicknames or author-controlled links.
  // Idempotency key protects uncertain retries made by the provider.
  let status='failed',providerId=null;
  try {
    const response=await fetcher('https://api.resend.com/emails',{
      method:'POST',headers:{'Authorization':'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':token},
      signal:AbortSignal.timeout(10000),redirect:'manual',
      body:JSON.stringify({from:SENDER,to:[to],subject,text})
    });
    if(response.ok) {
      const result=await response.json();
      providerId=typeof result.id==='string'?result.id:null;
      status='sent';
    }
  } catch { /* uncertain delivery: do not retry automatically */ }
  await db.prepare('UPDATE gitblog_reply_notifications SET state=?,updated=?,provider_id=? WHERE reply_id=?')
    .bind(status,Date.now(),providerId,id).run();
  return {status};
}
function hidePrivateFields(value) {
  if(Array.isArray(value))return value.map(hidePrivateFields);
  if(!value||typeof value!=='object')return value;
  return Object.fromEntries(Object.entries(value).filter(([k])=>!['mail','mailMd5','avatar','ip','ipRegion','uid'].includes(k)).map(([k,v])=>[k,hidePrivateFields(v)]));
}
export function wrap(handler,fetcher=fetch) {
  return {async fetch(request,env,ctx) {
    let body;
    if(request.method==='POST') {
      try {body=await request.clone().json()}catch{}
    }
    // Validate intentional email use; the client sends explicit opt-in.
    // Preserve native anonymous comments and do not accept a hidden email/QQ autofill.
    if(body?.event==='COMMENT_SUBMIT' && body.mail && body.gitblogReplyOptIn!==true) {
      const safe={...body,mail:''};
      request=new Request(request,{body:JSON.stringify(safe)});
      body=safe;
    }
    if(body?.event==='EMAIL_TEST') {
      // Read existing admin authorization using the native handler; never expose config.
      const authRequest=new Request(request,{body:JSON.stringify({event:'GET_CONFIG_FOR_ADMIN',accessToken:body.accessToken})});
      const authResponse=await handler.fetch(authRequest,env,ctx);
      let auth;
      try{auth=await authResponse.json()}catch{}
      const headers=new Headers(authResponse.headers);
      headers.set('Content-Type','application/json;charset=UTF-8');
      const reply=(obj)=>new Response(JSON.stringify(obj),{status:200,headers});
      if(auth?.code!==0)return reply({code:1401,message:'请先登录'});
      if(!safeMail(body.mail)||!env.RESEND_API_KEY)return reply({code:1,message:'邮箱或发信配置无效'});
      // A single test per UTC day, idempotent even if action times out.
      await ensureNoticeSchema(env.DB);
      const now=Date.now(),testid='admin-test-'+new Date(now).toISOString().slice(0,10);
      const claim=await env.DB.prepare('INSERT OR IGNORE INTO gitblog_reply_notifications(reply_id,parent_id,state,created,updated) VALUES(?,?,?,?,?)').bind(testid,'admin-test','claimed',now,now).run();
      if(claim.meta?.changes!==1)return reply({code:1,message:'今天已发起测试，请勿重复发送'});
      try {
        const response=await fetch('https://api.resend.com/emails',{
          method:'POST',headers:{'Authorization':'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'gitblog/'+testid},
          body:JSON.stringify({from:SENDER,to:[body.mail],subject:'小红鸡博客评论通知测试',text:'这是一封测试邮件，用于确认评论回复邮件通知可以正常送达。'})
        });
        const result=response.ok?await response.json():{};
        await env.DB.prepare('UPDATE gitblog_reply_notifications SET state=?,updated=?,provider_id=? WHERE reply_id=?').bind(response.ok?'sent':'failed',Date.now(),result.id||null,testid).run();
        return response.ok?reply({code:0,result:{ok:true,status:response.status,id:result.id}}):reply({code:1,message:'发信服务返回 HTTP '+response.status});
      } catch {return reply({code:1,message:'发信结果未确认，不自动重试'});}
    }
    const response=await handler.fetch(request,env,ctx);
    if(!body || !response.ok)return response;
    const event=body.event;
    if(!['COMMENT_SUBMIT','COMMENT_SET_FOR_ADMIN','COMMENT_GET','GET_RECENT_COMMENTS'].includes(event))return response;
    let result;
    try{result=await response.clone().json()}catch{return response}
    // Only new submissions can open an owner alert. Administrative retries
    // and manual hides never re-notify the owner.
    if(event==='COMMENT_SUBMIT' && result.code===0 && safeId(result.id)) {
      const task=notifySubmission(env,result.id,fetcher).catch(()=>{});
      ctx?.waitUntil(task);
    } else if(event==='COMMENT_SET_FOR_ADMIN' && result.code===0 && body?.set?.isSpam===false && safeId(body.id)) {
      const task=sendEligibleReply(env.DB,env.RESEND_API_KEY,body.id,fetcher).catch(()=>{});
      ctx?.waitUntil(task);
    }
    if(event==='COMMENT_GET'||event==='GET_RECENT_COMMENTS') {
      return new Response(JSON.stringify(hidePrivateFields(result)),{status:response.status,headers:response.headers});
    }
    return response;
  }};
}

