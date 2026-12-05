# GitPull 评论审核（Waline）

本模块只接入 `/admin/comments.html` 的审核队列，不切换文章页的评论提供商、不迁移 CloudBase 评论、不改备份。配置为空时继续显示旧评论管理页。

## 权限边界

创作后台默认用 CloudBase 管理密码。已登录的页面经既有 beacon 换取最多 60 秒、只可用于审核的签名凭证，不向新服务发送管理密码、原始编辑会话或 GitHub PAT。公开页面不会发起该流程。使用 GitHub PAT 登录的高级模式不访问此队列，需改用现有管理密码。网关只允许指定站点来源，且必须先验证签名；来源检查不是身份认证。接口仅支持列表、通过、标记垃圾、移回待审，不支持删除、导出或访问 GitHub。评论按纯文本展示。

## 接入顺序

1. 在隔离数据库中部署通过安全扫描和访客/审核测试的 Waline 版本，开启 `COMMENT_AUDIT=true`，在对外开放注册前完成管理员初始化。不要用老的测试密码。使用现成的 HTTPS 服务域名即可，不需要购买新域名。
2. 以 `node moderation/server.mjs` 运行网关，放在 HTTPS 反向代理之后，仅代理 `/api/moderation`。网关配置 `GITBLOG_ADMIN_ORIGIN=https://gitpull.cn`、`WALINE_ORIGIN`（实际 Waline HTTPS origin，无尾斜线）、`WALINE_MODERATOR_EMAIL`、`WALINE_MODERATOR_PASSWORD`、`WALINE_MODERATION_GRANT_KEY`（独立生成的 32 字节十六进制值）。默认只监听本机的 48128 端口，托管容器可配置 `HOST` 和 `PORT`。如用单独的生产实例，别把管理端配置到测试数据上。
3. 在现有 CloudBase 编辑函数 `gitblog-comments` 发布仅新增的 `WALINE_MODERATION_GRANT` 分支、同步同一把独立签名密钥。保留现有变量（包括编辑密码）、调用规则和定时任务，不为了审核把原函数开放给匿名调用。浏览器里的配置只包含网关 HTTPS URL，不含密钥。
4. 用隔离数据和正式后台的认证方式验收，再设置 `CONFIG.waline.moderationUrl` 为网关的完整路径。关掉该配置可退回旧管理页。正式站评论提供商单独灰度，旧评论及备份路径保持不变；不要因开通审核恢复会公开未过滤评论的备份任务。

测试：`node --test moderation/gateway.test.mjs`。
