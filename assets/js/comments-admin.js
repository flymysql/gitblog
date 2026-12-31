// Secure unified identity: the authenticated blog PAT is exchanged only with
// the owner's comment Worker, which verifies Github identity and returns a
// short-lived comment-only capability. No Twikoo password is sent to the browser.
import { mountAdminShell } from './admin-shell.js';
import { getToken } from './auth.js';
import { isTwikooReady, mountTwikoo } from './twikoo-comments.js';
import { CONFIG } from './config.js';
import { renderCommentText } from './comment-ink-preview.js';

const OWNER_ORIGIN = 'https://gitpull.cn';
const ENDPOINT = 'https://comments.gitpull.cn/admin';
const PAGE_SIZE=20;
let session='', expiresAt=0, sessionTask=null;
class ApiError extends Error{constructor(status,message){super(message);this.status=status}}
async function request(path,token,body){
  const response=await fetch(ENDPOINT+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body||{}),credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||result.ok!==true)throw new ApiError(response.status,result.error||'评论管理暂不可用');
  return result;
}
async function connect(){
  if(location.origin!==OWNER_ORIGIN)throw new Error('本地预览不会向正式服务发送 GitHub 凭证。请在正式博客中使用评论管理。');
  if(session && Date.now()<expiresAt-5000)return session;
  if(!sessionTask)sessionTask=(async()=>{
    const token=getToken();if(!token)throw new Error('请先登录 GitHub');
    const result=await request('/session',token,{});
    if(typeof result.session!=='string'||!Number.isFinite(result.expiresIn)||result.expiresIn>300)throw new Error('评论管理会话无效');
    session=result.session;expiresAt=Date.now()+result.expiresIn*1000;
    return session;
  })().finally(()=>{sessionTask=null});
  return sessionTask;
}
async function call(body,readOnly=false){
  try{return await request('/comments',await connect(),body)}
  catch(e){
    if(e.status===401){session='';expiresAt=0;if(readOnly)return request('/comments',await connect(),body);}
    throw e;
  }
}
const el=(tag,text='',cls='')=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
const btn=(text,fn,cls='btn btn-secondary')=>{const b=el('button',text,cls);b.type='button';b.addEventListener('click',fn);return b};

(async()=>{
  const ctx=await mountAdminShell({active:'comments',title:'评论管理'});
  if(!ctx)return;
  ctx.content.innerHTML=`<section class="admin-empty-card comment-admin-card">
    <div class="comment-admin-head"><div><h2>全站评论</h2><p>使用当前 GitHub 登录身份审核和回复评论。</p></div><button class="btn btn-secondary" type="button" data-refresh>刷新</button></div>
    <form class="comment-admin-filter"><label>状态<select data-filter><option value="HIDDEN">待审核</option><option value="VISIBLE">已公开</option><option value="">全部</option></select></label><label>搜索<input type="search" data-keyword placeholder="昵称、文章或评论内容" maxlength="100"></label><button class="btn btn-primary" type="submit">搜索</button></form>
    <p role="status" aria-live="polite" class="comment-admin-status" data-status></p><div data-rows></div>
    <div class="comment-admin-pager"><button data-prev type="button" class="btn btn-secondary">上一页</button><span data-page></span><button data-next type="button" class="btn btn-secondary">下一页</button></div>
    <details class="comment-admin-advanced"><summary>高级设置（原 Twikoo 面板）</summary><p>配置、导入和导出仍使用原有独立管理授权。</p><div id="twikooAdvanced"></div></details>
  </section>`;
  const root=ctx.content, status=root.querySelector('[data-status]'), rows=root.querySelector('[data-rows]');
  const prev=root.querySelector('[data-prev]'), next=root.querySelector('[data-next]'), pageLabel=root.querySelector('[data-page]');
  const filter=root.querySelector('[data-filter]'), keyword=root.querySelector('[data-keyword]');
  let page=1,total=0,loading=false,mutation=false,requestId=0;
  function setStatus(text,error=false){status.textContent=text;status.classList.toggle('error',error)}
  function controls(){prev.disabled=loading||mutation||page<=1;next.disabled=loading||mutation||page*PAGE_SIZE>=total;pageLabel.textContent=`第 ${page} 页 · ${total} 条`;}
  async function action(body,message){
    if(mutation||loading)return;
    mutation=true;controls();setStatus('正在处理…');
    for(const b of rows.querySelectorAll('button'))b.disabled=true;
    try{await call(body);setStatus(message);await load()}
    catch(e){setStatus(e.message||'操作结果未确认，请先刷新列表再尝试。',true)}
    finally{mutation=false;controls();for(const b of rows.querySelectorAll('button'))b.disabled=false;}
  }
  function render(result){
    rows.replaceChildren();
    if(!result.rows.length){rows.append(el('div','暂无评论','comment-admin-empty'));return}
    for(const c of result.rows){
      const card=el('article','','comment-admin-row');
      const meta=el('div','','comment-admin-row-meta');
      meta.append(el('strong',c.nick||'匿名'),el('span',c.visible?'已公开':'待审核',c.visible?'comment-state visible':'comment-state pending'));
      if(c.created)meta.append(el('time',new Date(c.created).toLocaleString('zh-CN')));
      card.append(meta);
      if(c.href && c.href.startsWith(OWNER_ORIGIN+'/')){const a=el('a',c.term,'comment-admin-link');a.href=c.href;a.target='_blank';a.rel='noopener noreferrer';card.append(a)}
      else card.append(el('span',c.term||'未知位置','comment-admin-link'));
      const content=el('p','','comment-admin-text');
      renderCommentText(content,c);
      card.append(content);
      const actions=el('div','','comment-admin-actions');
      actions.append(btn(c.visible?'隐藏':'通过审核',()=>action({action:'moderate',id:c.id,value:!c.visible},c.visible?'已隐藏':'已通过审核'),c.visible?'btn btn-secondary':'btn btn-primary'));
      actions.append(btn(c.top?'取消置顶':'置顶',()=>action({action:'pin',id:c.id,value:!c.top},'置顶状态已更新')));
      if(c.replyContext){
        actions.append(btn('回复',()=>{
          if(card.querySelector('textarea'))return;
          const form=el('form','','comment-admin-reply'), input=el('textarea');
          input.placeholder='以 Jimmy 身份回复（纯文本）';input.required=true;input.maxLength=1000;input.rows=4;
          const send=el('button','发送回复','btn btn-primary');send.type='submit';const cancel=btn('取消',()=>form.remove());
          form.append(input,send,cancel);card.append(form);input.focus();
          form.addEventListener('submit',async e=>{e.preventDefault();if(!input.value.trim())return;if(!confirm('确认公开这条回复？如对方选择了邮箱通知，将收到提醒。'))return;
            await action({action:'reply',context:c.replyContext,text:input.value},'回复已发送');});
        }));
      }
      actions.append(btn('删除',()=>{if(confirm('永久删除这条评论？此操作无法恢复。'))void action({action:'delete',id:c.id,confirm:true},'评论已删除')},'btn btn-secondary comment-admin-danger'));
      card.append(actions);rows.append(card);
    }
  }
  async function load(){
    const n=++requestId;loading=true;controls();setStatus('正在加载…');
    try{
      const r=await call({action:'list',page,type:filter.value,keyword:keyword.value},true);
      if(n!==requestId)return;total=r.count;render(r);setStatus('');
    }catch(e){if(n===requestId){rows.replaceChildren();setStatus(e.message||'加载失败，请刷新重试。',true)}}
    finally{if(n===requestId){loading=false;controls()}}
  }
  root.querySelector('.comment-admin-filter').addEventListener('submit',e=>{e.preventDefault();page=1;void load()});
  filter.addEventListener('change',()=>{page=1;void load()});
  root.querySelector('[data-refresh]').addEventListener('click',()=>void load());
  prev.addEventListener('click',()=>{if(page>1){page--;void load()}});
  next.addEventListener('click',()=>{if(page*PAGE_SIZE<total){page++;void load()}});
  root.querySelector('.comment-admin-advanced').addEventListener('toggle',e=>{if(e.target.open&&isTwikooReady()&&!root.querySelector('#twikooAdvanced').children.length)mountTwikoo(root.querySelector('#twikooAdvanced'),CONFIG.twikoo.notesTerm||'gitblog-notes-feed')});
  await load();
})();
