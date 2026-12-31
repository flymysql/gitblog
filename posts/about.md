---
title: 关于小红鸡
date: "2026-05-11T16:40:00+08:00"
updated: "2026-12-31T12:29:00+08:00"
author: Jimmy
tags: [杂七杂八]
summary: 我是 Jimmy，在腾讯做大模型推理基础设施和分布式存储。工作里琢磨怎样少算一遍相同的前缀，业余写远程开发工具，也写海岛上的往事。
---

你好，我是 **Jimmy**，在 GitHub 上叫 [flymysql](https://github.com/flymysql)，在这里叫小红鸡。

我在腾讯做系统软件。早些年做过图数据库的查询引擎和推荐系统，现在主要做大模型推理基础设施和分布式存储。

以前碰到一条慢查询，我会顺着执行计划往下翻。现在碰到一个等了半天才吐出第一个字的模型，我也会顺着一次请求往下查，看看时间到底花在哪儿了。

## 算过的东西，能不能少算一遍？

比如你跟模型聊了很久，下一轮只追问了一句「为什么」。如果这次请求落到了另一台机器上，前面那一长串对话，还要从头再算一遍吗？

我最近做的 **UltraCache** 就和这个问题有关。我们把推理机上空闲的内存和 SSD 用起来，让不同机器能复用已经算好的 KV Cache。不过，命中了缓存也得算一笔账。把它从另一台机器搬回来，真的比重新计算更快吗？

我把其中的取舍写进了 [《UltraCache：高性能 KV Cache 架构实践》](/post/20261229/)。如果你喜欢直接读代码，也可以看看我开源的 [PeerCache](https://github.com/flymysql/PeerCache)。它是给 SGLang HiCache 写的一个去中心化存储后端，[这篇笔记](/post/20260601/) 讲了怎样用 RDMA 把数据直接读到目标缓冲区。

## 写给自己用的工具

我常常在一台电脑上看代码，却要到另一台机器上编译和跑测试。于是我给 DeepSeek Harness 写了 [dsh-remote](https://github.com/flymysql/dsh-remote)，把远端目录、终端和 Git 改动放进同一个工作区。最近我又给它加了跨浏览器找回任务的功能。晚上在一台电脑上启动的任务，第二天换个浏览器，还能接着看。

我还写了两个小插件。[dsh-memory](https://github.com/flymysql/dsh-memory) 帮我记住上一次讨论过的项目约定，[dsh-browser-client](https://github.com/flymysql/dsh-browser-client) 让助手能跟我一起看当前打开的网页。

你正在读的[这个博客](https://github.com/flymysql/gitblog)也是我自己写的。文章存成 Markdown，推到 GitHub 后生成静态页面。后来我给它搭了间[海边工作室](/studio/)，把文章一本本摆上了左边的书架。

## 窗外的海

写代码之外，我还用「邻家酒肆」这个名字写东西。在[《静谧的生日夜晚》](/post/20260616/)里，我写了六岁那年在岛上过的生日。姐姐从村口小卖部拎回来一袋饼干，在煤油灯下分成三小堆，把稍大的一块推给了我。

最近又在折腾[雨巷片场](https://github.com/flymysql/ai-vedio)，试着把故事拆成分镜，做成短片。写程序时我总想着能不能少算一遍，做短片时倒是常常想，这个镜头能不能再来一遍。

如果你也在折腾类似的东西，欢迎[给我写信](mailto:flyphp@outlook.com)，或在[留言板](/notes.html)上留几个字、画一幅画。

[GitHub](https://github.com/flymysql) · [文章归档](/archives.html) · [订阅 RSS](/rss.xml)
