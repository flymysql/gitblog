// Public comments provider is Twikoo on Cloudflare.
import { notesFeedTerm, commentPathForPost } from './comment-term.js';
import { isTwikooReady, mountTwikoo } from './twikoo-comments.js';
export { notesFeedTerm, commentPathForPost };
export const giscusTermForPost = commentPathForPost;
export function getCommentsProvider() { return isTwikooReady() ? 'twikoo' : 'none'; }
export function isCommentsReady() { return isTwikooReady(); }
export function mountComments(targetEl, term, opts = {}) {
  if (!targetEl || !term) return false;
  if (!isTwikooReady()) {
    targetEl.textContent = '评论暂不可用；文章阅读不受影响。';
    return false;
  }
  return mountTwikoo(targetEl, term, opts);
}
export function mountNotesComments(targetEl, opts = {}) {
  return mountComments(targetEl, notesFeedTerm(), { ...opts, context: 'notes' });
}
