#!/usr/bin/env node
// Retired: the former raw CloudBase export wrote deleted comment bodies into
// the public Pages checkout. Fail before acquiring credentials or networking.
console.error('CloudBase 评论原始快照备份已退役。请勿将历史评论重新导出到公开仓库。当前 D1 备份应保存在仓库之外的私密目录。');
process.exitCode = 1;
