---
title: UltraCache：高性能 KV Cache 架构实践
date: "2026-12-29T17:57:00+08:00"
author: 刘金明
tags: [分布式存储, AI 基础设施, 项目介绍]
cover: ../assets/uploads/2026/12/ultracache-architecture/figure-01.webp
summary: UltraCache 是一套与推理服务伴生的高性能分布式 KV Cache，按网络域自动组池，利用推理机富余的内存、SSD 和 RDMA 带宽实现前缀复用。
---

> 首发于微信公众号「腾讯技术工程」，2026 年 12 月 29 日。作者：刘金明。[阅读原文](https://mp.weixin.qq.com/s/T0dWhlu5zu6evvYvW2aw5A)。

<strong>导语</strong>　UltraCache 是一套与推理服务伴生的高性能分布式 KV Cache。在 SGLang 或 vLLM 中一次配置，即可利用推理机富余的内存、SSD 和 RDMA 带宽，按网络域自动组池，随推理服务弹性扩缩容，无需独立部署缓存集群。在 SGLang HiCache 多进程压测中，UltraCache 的单机聚合读吞吐达到 <strong>122.89 GiB/s</strong>，写吞吐达到 <strong>157.78 GiB/s</strong>。

## 1 背景

在大规模推理平台上，同一服务常常跨机房部署，实例数量随负载变化。业务团队单独部署和维护分布式 KV Cache 时，面临四个问题。

-   <strong>推理机的空闲资源没有充分利用。</strong> 独立缓存集群需要扩容时，推理机上仍有富余的主机内存、本地 SSD 和 RDMA 带宽。
-   <strong>跨机房部署增加了运维成本。</strong> 以某推理服务为例，一次部署就涉及两个平台集群、三组资源。不同机房或资源组的 RDMA 网络彼此隔离时，业务团队要为每个网络域分别申请缓存机器、规划容量、维护节点列表。
-   <strong>两套集群的扩缩容难以同步。</strong> 高峰期，推理实例已上线，缓存带宽却跟不上请求量。流量回落后，缓存集群若未及时缩容，又会闲置一批机器。
-   <strong>推理节点下线时，本机缓存也随之失效。</strong> 一段长前缀的 KV 如果只留在原机上，接手请求的实例就要重新计算整段前缀。

我们的选型目标是让缓存随推理服务一起部署和扩缩容。每台新加入的推理机都能提供缓存容量和带宽，并分担索引查询与更新。

![图 1](../assets/uploads/2026/12/ultracache-architecture/figure-01.webp)

灰色内存和 SSD 图标表示示例中尚未利用的容量。三种方案都能通过 RDMA 传输数据

<strong>在我们早期的部署中，单机索引服务成为性能瓶颈。</strong> 随着缓存规模扩大，新增存储节点分担了数据读写，但单台 Master 仍要维护所有对象的副本位置，处理各实例的位置查询和写入、淘汰触发的索引更新。

<strong>独立部署的共享存储通常依赖相对固定的存储节点。</strong> 新推理机通过客户端即可读写共享数据，但本机空闲的内存和 SSD 不会自动加入共享缓存。要把这台机器的 SSD 纳入共享存储，还需部署存储服务、配置磁盘和副本链。推理机频繁上下线时，存储集群很难同步扩缩容。

为此，我们设计了 UltraCache，一套<strong>与推理服务伴生的分布式 KV Cache。</strong>推理服务启动时，UltraCache 在同一台机器上启动缓存服务，利用富余的主机内存、本地 SSD 和 RDMA 带宽，按网络域自动组池。推理机上线或下线时，对应的缓存节点随之加入或退出，业务无需单独部署和维护缓存集群。启用 WFS 共享冷备后，接手节点还能从共享目录读回原节点已备份且仍有效的 KV。

<strong>新增推理机既提供缓存容量和带宽，也分担索引压力。</strong> UltraCache 的 Master 负责管理成员。客户端按 Key 在本地计算对象归属，直接访问对应节点。各节点独立维护本地索引、处理读写。

## 2 开箱即用的接入与自动组池

### 2.1 快速接入

已有 [SGLang HiCache](https://docs.sglang.io/docs/advanced_features/hicache_design) 或 vLLM 服务接入 UltraCache，只需<strong>安装插件，在原有启动配置中指定 UltraCache 后端和缓存池 App ID。</strong>同一业务中需要共享缓存的实例使用相同的 App ID。

![图 2](../assets/uploads/2026/12/ultracache-architecture/figure-02.webp)

配置一次后，业务照常增减推理实例。UltraCache 随推理服务启动，自动发现节点、更新路由。<strong>业务无需另建缓存集群，也无需维护节点地址。</strong>

### 2.2 同机部署与多机房自动组池

UltraCache 的客户端（Client）嵌入推理进程，服务端（Server）作为独立进程在同机启动。Client 直接访问本机 Server，或通过 RDMA 访问远端 Server，KV 数据不经过 Master。

![图 3](../assets/uploads/2026/12/ultracache-architecture/figure-03.webp)

1　虚线表示心跳和成员快照，实线表示数据访问

<strong>跨机房部署沿用同一份配置和 App ID，UltraCache 按网络域自动分池。</strong> 平台注入集群名和资源标签，UltraCache 将它们与 App ID 组合成服务发现路径。如下表所示，同一个 App ID 在三组资源上自动形成三个独立的缓存池。

| 业务配置的 App ID | 平台集群 | 资源标签 | 自动加入的缓存池 |
| --- | --- | --- | --- |
| myapp | cluster-a | 标签 1 | 缓存池 A |
| myapp | cluster-a | 标签 2 | 缓存池 B |
| myapp | cluster-b | 标签 1 | 缓存池 C |

表中前两组机器同属一个集群，资源标签不同，分别加入缓存池 A 和 B。部署环境需保障同池机器之间的 RDMA 连通性。

Server 向 Master 上报心跳，Client 定期获取成员列表。Master 暂时不可达时，Client 沿用上次确认的成员列表，默认最长 5 分钟。列表过期后，Client 停止使用旧路由，避免把请求发给已退出的节点。

### 2.3 缓存层次与对象路由

SGLang HiCache 管理 L1 显存和 L2 主机内存。UltraCache 提供 L3 共享缓存，常用的 KV 由 Server 内存提供，业务可按需启用本地 SSD 和 WFS 分布式文件系统。

![图 4](../assets/uploads/2026/12/ultracache-architecture/figure-04.webp)

2　L2 和 L3 都使用主机内存。L2 由单个推理实例管理，L3 供池内多个实例共享

<strong>跨实例复用 KV 的前提是内容一致、布局兼容。</strong> 即使输入文本相同，模型也会影响 KV 的内容，并行方式则决定每个进程保存哪部分数据。UltraCache 通过命名空间区分应用、模型、兼容标签和流水线并行（PP）阶段，隔离不兼容的数据。

![图 5](../assets/uploads/2026/12/ultracache-architecture/figure-05.webp)

3　同一 PP 阶段内，两个张量并行（TP）Rank 可以共享内容相同的 MLA 主 KV。按 Rank 切分的 MHA 则分别保存各自的 K 和 V

Client 根据成员列表构建一致性哈希环。成员列表和映射规则相同时，实例甲写入对象 X、实例乙读取对象 X，都会定位到同一个节点 A。对象写入或淘汰时，只需更新 A 的本地索引。

### 2.4 批量探测与读写流程

<strong>哈希环定位节点，批量探测确定可复用的连续前缀。</strong> Client 在传输 KV 前先查询各页是否存在，跳过本次推理用不到的数据。

以实例乙读取连续四页 KV 为例，每页对应一个对象。Client 按目标节点分组，并行查询各组，再按原页序合并结果。

![图 6](../assets/uploads/2026/12/ultracache-architecture/figure-06.webp)

4　P1、P2、P4 均命中。P3 缺失，前两页构成可连续复用的前缀

Client 并发读取 P1、P2，将数据放入引擎分配的主机内存，再由引擎加载到显存。引擎从 P3 开始计算剩余内容，Client 无需单独读回 P4。

写入沿用同一套映射规则。<strong>每个对象只写入一台 Server，省去前台同步写副本的开销。</strong>

## 3 KV 读写性能与推理收益

Client 在本地计算对象归属，按目标节点分组并行读写，省去逐个向 Master 查询位置的往返。读取跨块存放的内存对象时，Server 还支持分段发送，减少数据复制。

### 3.1 HiCache 读写性能实测

我们通过 SGLang HiCache 存储接口测试了七组配置。在 <strong>8 个进程、每进程 8 个线程、每批 256 页</strong>的配置下，UltraCache 的聚合读吞吐达到 <strong>122.89 GiB/s</strong>，写吞吐达到 <strong>157.78 GiB/s</strong>。

测试机配备双路 AMD EPYC 9K84、2.2 TiB DDR5 和 8 张 200 Gbps ConnectX-7 网卡，使用 RoCE 网络。每页 1 MiB，读测试前先写入测试 Key。每组配置读、写各测一次，单进程各组稳态采样 10 秒。

<strong>本节统计 HiCache 存储接口的聚合吞吐。</strong> 将各进程每秒成功处理的页数相加，再乘以页大小，得到接口每秒处理的数据量。单机跨网带宽和新增落盘量需分别计量。端到端推理收益见本章的长文档问答测试。

![图 7](../assets/uploads/2026/12/ultracache-architecture/figure-07.webp)

5　UltraCache 在七组配置下的 HiCache 读写吞吐

<strong>单进程 4 线程时，两种批大小下的读写吞吐均超过 100 GiB/s。</strong> 以每批 128 页为例，线程数从 1 增至 4 后，读吞吐从 44.30 增至 101.58 GiB/s，写吞吐从 44.94 增至 109.78 GiB/s。

图 5 最后一组同时提高了并发度和批大小，每批最多处理 256 MiB。下表列出该配置下的聚合吞吐和单批时延，其中批写 P99 为 1.18 秒。

| UltraCache | 吞吐（GiB/s） | 平均耗时 | P50 | P95 | P99 |
| --- | --- | --- | --- | --- | --- |
| 批读 | 122.89 | 129.78 ms | 130.01 ms | 185.37 ms | 249.25 ms |
| 批写 | 157.78 | 101.02 ms | 78.86 ms | 89.85 ms | 1,180 ms |

### 3.2 RDMA 分段发送与直接接收

同一段前缀写入一次，后续请求会反复读取。为了减少数据复制，[WFS Ultra](https://news.qq.com/rain/a/20260211A05QSV00) 在传统网络下通过 `sendfile` 和 `splice` 优化文件读取，UltraCache 则在 RDMA 读路径上采用分段发送和直接接收。

以 HiCache 的 `page_first_direct` 布局为例，一个 4 MiB 对象分散在四个不连续的 1 MiB 缓存块中，引擎需要把它读到一个连续的主机内存页。若两端都用临时缓冲区中转，发送端需要先拼接这四个块，接收端再将数据复制到目标页。

![图 8](../assets/uploads/2026/12/ultracache-architecture/figure-08.webp)

6　Server 分段发送四个离散块，Client 按对象偏移将数据写入引擎指定的连续 Host 页

<strong>发送端省去拼接。</strong> 对象命中 Server 内存且各块共用同一个注册句柄时，Server 按对象偏移列出各块的地址和长度（IOV），交给 UCX 分段发送。

<strong>接收端省去中转。</strong> Client 预先注册引擎的主机内存池。满足 Rendezvous（RNDV）传输条件时，数据直接写入引擎指定的目标页。

该优化适用于跨块读取，普通多块写入仍通过中转缓冲区完成。上一节使用 1 MiB 页测量接口吞吐，本节说明跨块读取如何减少复制。

### 3.3 长文档问答的首 Token 时延与请求吞吐

-   <strong>测试环境</strong>　4 机 32 卡（RTX PRO 5000），使用 SGLang 运行 GLM-5.3（TP8、PP4、FP8 KV）。每组 120 条请求，每条输出 128 个 Token。预写和预热在计时前完成。
-   <strong>测试矩阵</strong>　以无缓存复用为基线，对比 UltraCache 内存、UltraCache 本地 SSD 和 UltraCache WFS，共 19 组测试。单并发下测试 8K、32K、128K 输入，缓存组各档均新增 1K。32K 输入另测两种配置，分别为复用 16K（并发 1）和复用 31K（并发 4）。

![图 9](../assets/uploads/2026/12/ultracache-architecture/figure-09.webp)

6a　目标复用长度仅适用于缓存组，1K 代表 1,024 个 Token。右侧显示 UltraCache 内存组相对同档无缓存复用基线的首 Token 时延（TTFT）中位数降幅

<strong>输入长度相同时，复用的前缀越长，GPU 需要计算的输入就越短。</strong> 单并发、32K 输入下，UltraCache 内存组复用 16K 时，首 Token 加速比为 1.34 倍，复用 31K 时达到 8.58 倍。加速比按无缓存复用组与缓存组的 TTFT 中位数之比计算。

<strong>并发为 4、输入 32K、目标复用 31K 时，UltraCache 内存组的请求吞吐达到基线的 4.45 倍，</strong>从 0.215 增至 0.956 请求/秒。从发出请求到收完回答，端到端时延中位数从 <strong>19.471 秒降至 4.096 秒</strong>，缩短了 78.96%。

![图 10](../assets/uploads/2026/12/ultracache-architecture/figure-10.webp)

6b　请求吞吐按指定并发下的完成请求数除以计时窗口总时长计算。倍数按原始数据计算。实心点表示 TTFT 中位数，空心点表示 P95

## 4 分层存储与缓存淘汰

Server 在内存中保留常用 KV，用本地 SSD 扩大单机缓存容量，通过共享 WFS 支持跨机恢复。KV 从内存淘汰后，SSD 和 WFS 上已有的副本仍按各自的规则保留。

![图 11](../assets/uploads/2026/12/ultracache-architecture/figure-11.webp)

7　SSD 和 WFS 可分别启用。KV 写入内存后，PUT 即可返回，无需等待后台备份完成

### 4.1 内存淘汰

图 4 中，P3 缺失时，P4 即使命中也无法接续前缀。若只按最近访问时间淘汰，大量新写入的文档页就会排在常用前缀之前，增加前缀中间页被淘汰的风险。

为优先保留反复读取的 KV，Server 按 Key 分片，每个分片独立维护冷、热两个队列。<strong>先淘汰冷队列中的对象，冷队列为空时才从热队列淘汰。</strong> 每个队列内按 LRU 淘汰最久未用的 KV。

![图 12](../assets/uploads/2026/12/ultracache-architecture/figure-12.webp)

7a　若无新访问或队列调整，淘汰顺序为 A → B → C → D → E → F

新写入的 KV 进入冷队列，每次内存 GET 命中都会增加读计数。读计数达到阈值后，Server 在最后一个使用者释放引用时，将这份 KV 移入热队列。

<strong>读计数随分片的淘汰次数衰减。</strong> 例如，业务更换系统提示词后，旧提示词即使不再使用，历史读计数依然很高。为避免旧热点长期占用内存，同一分片每累计淘汰一批对象，Server 就将热队列中各对象的读计数减半。计数低于阈值的 KV 退回冷队列。使用中的 KV 暂不参与淘汰和减半。

![图 13](../assets/uploads/2026/12/ultracache-architecture/figure-13.webp)

7b　退回冷队列只改变淘汰优先级，KV 仍可复用

### 4.2 本地 SSD 与 WFS 共享冷备

<strong>本地 SSD 支持在原机上复用 KV。</strong> 以节点 A 缓存一段长文档为例，启用本地 SSD 后，Server 先将 KV 写入内存，再在后台写盘。写盘期间，Server 保留对应的内存块。写盘完成后，内存淘汰这份 KV 不会删除 SSD 上的副本。

节点 A 上的 Server 进程重启时，只要原目录和有效文件仍在，就能扫描目录重建索引。下次请求这段文档时，若内存未命中、SSD 命中，Server 先将 KV 读回内存，再返回给客户端。

<strong>WFS 共享冷备支持跨机恢复。</strong> 如果整台机器被回收，接手请求的节点就无法访问原机的 SSD。启用共享冷备后，节点 A 会将写入内存的 KV 异步备份到 WFS 的共享目录。

为了避免排队期间一直占用内存，备份队列只记录要备份的对象信息。任务执行时，A 优先从内存取数。若这份 KV 已从内存淘汰，且本地 SSD 上有可用副本，A 从 SSD 读回数据，核对一致后补写到 WFS。

当节点 A 被回收时，接手的节点 B 可从有权访问的共享目录读回 A 退出前已备份且仍有效的 KV。校验通过后，<strong>B 先向客户端返回数据，再按可用内存回填缓存。</strong> 本次读取无需等待回填。

### 4.3 Touch 与空间回收

公共提示词反复命中内存时，请求无需读取 SSD 和 WFS 上的副本。仅看文件访问时间，清理程序就难以区分常用前缀的冷备和长期闲置的文件。

<strong>Touch 让冷备也能记录内存中的访问。</strong> 图 7c 中，内存命中对象 A 后，SSD 将 A 移到最近使用的一端，优先淘汰的对象从 A 变为 B。

![图 14](../assets/uploads/2026/12/ultracache-architecture/figure-14.webp)

7c　Touch 只更新访问记录，无需重写 KV

-   <strong>命中内存时</strong>，若本地 SSD 有副本，Server 优先调整它在淘汰队列中的位置，并按需异步刷新文件访问时间。只有本机保留了该 KV 的 WFS 读写记录，才会检查是否需要刷新 WFS 文件的访问时间。
-   <strong>从 SSD 读回时</strong>，Server 直接更新本地淘汰顺序和文件访问时间。本次读盘不触发 WFS 刷新。
-   <strong>从 WFS 读回时</strong>，Server 校验数据，通过后按需异步更新共享文件的访问时间。

为减少文件操作，Server 在本机按 Key 合并异步刷新，间隔约为 <strong>60 秒</strong>。这个间隔只限制文件时间的异步更新，SSD 淘汰顺序可立即调整。间隔到期后，由下一次符合条件的读取触发刷新。仅探测 Key 是否存在，不刷新文件时间。

<strong>本地 SSD 与 WFS 独立回收空间，优先清理最久未用的文件。</strong> WFS 按 Key 把文件分配到不同的子目录，每个子目录称为一个桶。单桶和全池分别判断用量，单桶超限即可触发桶内回收。

-   <strong>本地 SSD</strong>　预计本次写入将超过本机配额时，先清理旧文件，目标是写入后占用本机配额的 <strong>90%</strong> 左右。
-   <strong>WFS 单桶</strong>　用量超限时，只清理该桶内的文件，目标是将用量降至桶配额的 <strong>90%</strong>。
-   <strong>WFS 全池</strong>　用量超过总配额的 <strong>95%</strong> 时，触发全池回收，目标是将用量降至总配额的 <strong>85%</strong>。

WFS 取文件访问时间和修改时间中较晚的一个来判断新旧。为保护扫描后又被使用的文件，WFS 在删除前再次核对，跳过内容已变更或访问时间已更新的文件。

## 5 故障处理与弹性扩缩容

假设 Key X 由节点 A 负责。<strong>新写入只发给当前负责 X 的节点。</strong> 节点故障或退出时，客户端可借助 WFS 共享冷备读回已有的 KV。纯扩容时，客户端可按需回读原节点。引擎复用连续命中的前缀，从首个缺失页开始计算剩余内容。

![图 15](../assets/uploads/2026/12/ultracache-architecture/figure-15.webp)

8　X 原先由 A 负责。X 改归 B 后，新写入只发给 B，虚线表示 B 未命中时的回读路径

### 5.1 客户端与节点暂时断连

假设实例甲与节点 A 断连，但 Master 仍收到 A 的心跳，实例乙也在按原路由访问 A。若甲自行把 X 写到 B，乙再去 A 查找时，就读不到甲写在 B 上的 KV。

因此，<strong>甲只在本地隔离 A，不改变 X 的归属。</strong> 隔离期间，甲暂停向 A 发送读写请求，也不把 X 的写入转给 B。连接恢复、探测通过且 A 仍负责 X 时，甲恢复向 A 读写。

<strong>启用 WFS 共享冷备后，其他节点可代读。</strong> 断链或 A 被隔离时，甲可先请求本机 Server 代读 WFS。若本机未取到数据，且路由正常、请求尚未超时，甲可再选同一共享存储域内的一台健康节点代读。

### 5.2 节点故障退出与主动缩容

<strong>故障退出和主动缩容通过同一套成员变更流程切换路由。</strong> 节点 A 宕机后，心跳中断。主动缩容时，A 上的 Server 默认先停报心跳，短时间内继续处理按旧路由发来的请求，为客户端更新路由留出时间。两种情况下，Master 都在心跳超时后将 A 移出成员列表。

大幅缩容时，客户端会复核成员列表。复核期间，已确认留在池中的节点继续接收原先由它们负责的写入。确认 A 退出后，客户端重建哈希环。假设 X 改归 B，后续读写按新路由执行。

-   <strong>新写入只发给 B。</strong> 客户端在发送前再次核对路由，避免将 X 发给已退出的 A。切换前失败的写入不自动补发。
-   <strong>读取先查 B 的内存和本地 SSD。</strong> 两者均未命中时，若 B 有访问权限、存储域和目录布局一致，B 可从 WFS 读回仍有效的冷备。仅保存在 A 上且没有可用冷备的部分由引擎重算。

我们在四台机器上验证了跨节点恢复。确认 704 个对象全部完成 WFS 冷备后，保留全部四台机器，重启 Server 并切换哈希映射。<strong>其中 557 个对象改由其他节点负责，704 个对象全部读回，逐字节校验一致。</strong>

### 5.3 纯扩容时回读原节点

<strong>纯扩容采用按需回读，省去集中迁移历史 KV 的开销。</strong> 假设 B 加入后，X 从 A 改归 B。对于仍保存在 A 上的 KV，客户端可通过扩容前的哈希环定位 A。

<strong>新写入只发给 B，读取也先查 B。</strong> 扩容前后的成员列表均有效且节点只增不减时，已有客户端保留旧哈希环，最长 10 分钟。扩容后新启动的客户端只持有新环。

只有当 B 明确返回未命中、旧环仍有效且请求尚未超时时，客户端才回读 A。B 超时不触发回读。回读结果直接用于本次请求，不自动补写到 B。

## 6 线上实践

目前，UltraCache 已在 7 个推理应用中上线，覆盖数百台推理机、数千张 GPU 卡，单日分布式缓存命中达数百亿个输入 Token。下面以两组内部推理服务为例，介绍日常推理中的前缀复用和多环部署下的 WFS 共享冷备。

### 6.1 推理服务的前缀复用

第一组服务使用 SGLang HiCache，启用了 UltraCache 内存和本地盘，未启用 WFS 共享冷备。

在连续 15 小时的线上流量中，第一组服务处理了 34.66 亿个输入 Token，其中 15.69 亿个输入 Token 复用了 UltraCache 中的 KV，占 45.26%。引擎直接使用读回的 KV，省去这部分前缀的重复计算。

![图 16](../assets/uploads/2026/12/ultracache-architecture/figure-16.webp)

9　按输入 Token 统计，同一前缀每次复用都计入。UltraCache 复用量包含本机和远端 Server 的命中量。总复用量减去 UltraCache 复用量，得到其他缓存的复用量

汇总整个服务时，先分别累加各个实例的复用 Token 数和输入 Token 数，再用前者除以后者，得到整体复用率。

### 6.2 多环部署与 WFS 冷备

如图 10 所示，第二组服务部署在 3 个平台集群。业务只配置一个缓存池 App ID，UltraCache 就按集群和资源标签自动组建了 4 个独立的缓存环，无需逐环维护节点列表。

![图 17](../assets/uploads/2026/12/ultracache-architecture/figure-17.webp)

10　以集群 1 为例，环 A 将 KV 异步备份到 WFS 1 的共享目录，环 B 可按需读回

<strong>两个环各自路由，复用 KV 无需跨环直连。</strong> 请求转到环 B 后，接手节点先查本环的内存和本地 SSD。两者均未命中时，只要两个环能访问同一 WFS 目录，且 KV 命名空间和布局兼容，接手节点就可读回环 A 已备份且仍有效的 KV。

<strong>未开启 WFS 冷备的观测时段内，推理节点更替频繁，整体命中率偏低，各小时之间的波动也较大。</strong> 这一时段的表现不能代表节点稳定运行时的常态。

节点更替时，缓存节点随推理服务退出或加入哈希环。新实例的本地缓存为空，部分 Key 也随之改由其他节点负责。原节点退出后，若 KV 只保存在原机内存和 SSD 上，引擎就要从首个缺失页开始重算。

<strong>开启 WFS 冷备后，原机退出前备份的 KV 仍可复用。</strong> 接手节点从共享目录读回有效副本，校验通过后交给引擎。图 11 对比了第二组服务开启 WFS 前后相同时段的线上命中率，每组连续统计 5 小时。两期均使用 UltraCache 内存和本地 SSD。

![图 18](../assets/uploads/2026/12/ultracache-architecture/figure-18.webp)

11　橙色虚线对应未开启 WFS 冷备且推理节点频繁更替的时段。按应用汇总各实例的 Prefill 数据。整体命中率为命中引擎本地缓存或 UltraCache 的 Token 总数除以输入 Token 总数

未开启 WFS 冷备时，5 小时整体命中率为 72.48%，开启后为 96.52%，相差 24.04 个百分点。按命中来源拆分，引擎本地缓存的命中占比增加 21.46 个百分点，UltraCache 各层合计复用的输入 Token 占比从 41.64% 升至 44.22%，增加 2.58 个百分点。

推理节点频繁更替时，即使接手节点的内存和本地 SSD 都未命中，请求仍有机会命中 WFS 中的有效副本。引擎可以直接复用这部分前缀的 KV，减少重复计算。

## 7 总结

<strong>缓存与推理服务伴生。</strong> UltraCache 利用推理机富余的主机内存、SSD 和 RDMA 带宽，按网络域自动组池，随推理服务扩缩容。每台新增推理机都能分担索引查询和数据读写。

<strong>复用前缀，降低时延、提高吞吐。</strong> 在 GLM-5.3 长文档问答测试中（并发 4、输入 32K、目标复用 31K），UltraCache 内存组的端到端时延中位数比无缓存复用组缩短了 78.96%，请求吞吐达到后者的 4.45 倍。

<strong>一次配置即可接入。</strong> 已有 SGLang HiCache 或 vLLM 服务只需安装插件，在启动配置中指定 UltraCache 后端和缓存池 App ID，无需另建缓存集群或维护节点列表。

## 参考文档

-   [微信 WFS 传统 TCP 网络 Fio 跑满 200Gb 网卡实践](https://news.qq.com/rain/a/20260211A05QSV00)
-   [SGLang HiCache 系统设计与优化](https://docs.sglang.io/docs/advanced_features/hicache_design)
-   [Mooncake Store 架构设计](https://kvcache-ai.github.io/Mooncake/design/store/mooncake-store.html)
