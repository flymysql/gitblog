// 评论管理使用独立 Twikoo 管理权限，不转发 GitHub Token。
import { CONFIG } from './config.js';
import { mountAdminShell } from './admin-shell.js';
import { isTwikooReady, mountTwikoo } from './twikoo-comments.js';

(async () => {
  const ctx=await mountAdminShell({active:'comments',title:'评论管理'});
  if(!ctx)return;
  ctx.content.innerHTML=`<section class="admin-empty-card"><h2>Twikoo 评论管理</h2>
    <p>点击下方评论组件右下角齿轮，使用独立 Twikoo 管理密码登录。管理面板可查看全站评论、审核及回复，不使用 GitHub Token。</p>
    <p>历史留言暂未迁移。请勿在评论输入框中填写管理密码。</p>
    <div id="twikooAdminRoot"></div></section>`;
  if(!isTwikooReady()) {ctx.content.querySelector('#twikooAdminRoot').textContent='Twikoo 尚未启用。';return;}
  mountTwikoo(ctx.content.querySelector('#twikooAdminRoot'),CONFIG.twikoo.notesTerm || 'gitblog-notes-feed');
})();
