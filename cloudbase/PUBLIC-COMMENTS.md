# 访客评论恢复与验收

`gitblog-comments-public` 复用新环境中现有的评论和限频集合，只提供可见评论读取与文字发表/回复。它不替换旧函数、不部署定时器，也不接收后台、导出、清理、图片上传或编辑器操作。实时图片、邮件通知和管理端恢复不在这次切换范围。旧评论数据不迁移、不删除。

1. 在测试环境确认 `gitblog_comments` 和 `gitblog_comment_rates` 集合已存在。运行 `node --test cloudbase/tests/public-comments.test.cjs`；用自己的 CLI 登录，不复制密钥。
2. 在新版 CloudBase CLI 支持的运行时中，使用 `node cloudbase/stage-public-comments.mjs ENV_ID` 生成独立项目。进入输出目录，确认函数名称为 `gitblog-comments-public`、处理器为 `index.publicMain`，用 `tcb fn deploy gitblog-comments-public -e ENV_ID` 部署。不要覆盖旧函数或给访客函数配置旧函数的后台密钥。
3. 开启访客匿名登录；仅为新函数配置 `"invoke": "auth != null"`，保留其他规则，勿用全局通配放开。检查云端现有的审核与限频需求后再开写入。不要开放数据库的客户端读写。
4. 为静态托管绑定经过备案的 HTTPS 域名，核实 DNS、TLS 和 SDK 安全域名。执行仓库现有的嵌入页部署命令更新组件。确认新域能直接加载组件，不通过测试域名的提示页；检查无痕环境里的匿名调用。预发布环境验证正文读写和回读；不要在生产文章投放测试评论。
5. 最后设置 `assets/js/config.js` 中 `publicCommentFunctionName: "gitblog-comments-public"` 和 `publicCommentEmbedBaseUrl: "https://已验证的托管域名"`，提高资源版本并重新打包/发布主站。原有后台和访问计数继续使用它们原先的设置。正式切换后从一篇文章及留言板验证实时列表。要回滚时清空这两个字段并重新打包，不删除或迁移数据。

不要以此次部署恢复公开备份；完整数据导出只能保存到私有位置。
