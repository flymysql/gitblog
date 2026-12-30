import { escapeHtml } from './markdown-render.mjs';
const POST_URL_KEY_RE=/^\d{8}(-\d+)?$/;
export function commentPathForPost({slug,urlKey}={}) {
  const k=String(urlKey||'').trim();
  return POST_URL_KEY_RE.test(k)||['welcome','about'].includes(k)?k:String(slug||'').trim();
}
export function pvPathForPost(post){
  const term=commentPathForPost(post);
  return term?'/post/'+term:'';
}
export function lookupPostPv(index,post){
  const v=index?.pagePvMap?.[pvPathForPost(post)];
  return Number.isSafeInteger(v)&&v>=0?v:null;
}
// The legacy export is stale and includes deleted/possibly private comments.
// Only live Twikoo counts are authoritative. No historic comment content in generated pages.
export function lookupPostCommentCount(index,post){const n=index?.commentCountMap?.[commentPathForPost(post)];return Number.isSafeInteger(n)&&n>=0?n:null;}
export function lookupPostComments(){return [];}
export function formatBuildCount(n){return Number.isSafeInteger(n)&&n>=0?String(n):'—';}
export function buildListStatsHtml(pv,comments,{showPv=true,showCm=true}={}){
  return [
    showPv&&pv!=null?`<span class="post-stat-pv" title="阅读">👀 ${escapeHtml(formatBuildCount(pv))}</span>`:'',
    showCm&&comments!=null?`<span class="post-stat-cm" title="评论">💬 ${escapeHtml(formatBuildCount(comments))}</span>`:''
  ].filter(Boolean).join(' ');
}
export function buildCommentsPreviewSection(){
  return '<section class="comments"><div class="comments-title">评论</div><div id="commentsRoot"></div><p class="comments-end-hint" hidden aria-hidden="true"></p></section>';
}
