# 海边工作室

在博客首页点「进入 3D 工作室」，或在站点同源路径 `/studio/` 打开。使用 WebGL 2、ES 模块和浏览器的 gzip 解压能力。普通博客首页保持静态可读，工作室的脚本、纹理和模型只在进入房间后加载。

## 操作

- 手机竖屏进入时会同时看到书架和工作台。点物品上的文字即可使用，按住标签拖动也能转身。横竖屏切换会按新画幅调整全景。
- 点木地板可以沿路径走到金色圆环处，路上会绕过桌椅。再点一次地板会换目的地，WASD 或漫游摇杆可以随时接管。拖动转身，左右方向键转向，上下方向键前进后退。靠近机柜、窗边、留言簿、台灯、工具箱或桌面时，按 E 或点交互提示。
- 左墙的书架和房间共用第一人称相机。点击「文章书架」会走向书架。近处点书脊、封面或按 E 就会伸手拿书，远处点书会先走过去。在书柜前向右拖，书会跟着向右移，露出左边的书。向左拖则看到右边。在电脑上可用左右方向键或按住 Shift 拖动转身。手机单指拖动浏览，双指同向滑动转身，双指捏合缩小并退开。也可以点书架下方的「退后」。搜索框里用上下键切换结果，回车取书，底部箭头可以逐本浏览。
- 阅读时双手托着信纸，纸面可以滚动。按 Esc 或点「放回」将书放回原位，保留站位、缩放和搜索条件。在房间里，滚轮或双指轻微缩放可以看细节，继续缩小会从当前位置后退并回正视线。在书架前按 Esc 也能退开。在信纸外滚轮缩小或双指捏合可放回书并退开。点空白墙面、信纸外的背景或「全景」能回到房间全景。点到可见地板会结束当前交互并走向落点。公式、流程图等需要文章页脚本的内容会以源码显示，可从「查看原文」切换到完整文章页。
- 「工具箱」和「留言板」分别使用同站的 `/tools/` 和 `/notes.html`。Twikoo 沿用主站讨论路径和权限，收发留言需要网络。预览站提交的留言也会进入正式讨论区。
- 手机打开留言板就能写字和画画，电脑上点「手写与绘画」展开。画完后点「附到留言」，可选填文字或预览，再点「发送」。画稿草稿在当前标签页的会话中暂存，关闭前可保存为 PNG。公开留言用站内链接保存可见笔迹，擦除的部分不写入链接。画稿和正文共用留言长度，笔迹会按可用空间简化，过于复杂时会提示精简或保存图片。
- 直达入口包括 `/studio/#books`、`/studio/#tools`、`/studio/#notes` 和 `/studio/#read/20261229`。

## 构建和数据

在仓库根目录运行 `npm ci` 和 `npm run bundle`。按博客既有流程构建文章即可更新书架。用仅监听本机的 HTTP 静态服务器预览，直接双击 HTML 无法读取模型和文章。不要把工作目录或管理配置发布到其他服务器。

`src/volumes.js` 将每篇公开文章排成带封面、弧形书脊和纸页的独立网格。`data/posts.json` 是索引，正文读取 `post/<urlKey>/index.html`。书架每批最多 90 本，搜索和逐本浏览可以跨批。发布新文章不需要重新运行 Blender。工作室打包时按 JS、CSS 和资产计算同一个版本号。

`src/walker.js` 的手动行走、点击寻路和沿柜移动共用家具轮廓与观看距离。书柜前默认留出 1.30 米，最近 1.03 米。机柜和展示柜至少留出 0.65 米，桌椅留出约 0.43 至 0.46 米。调整房间布局时同步更新这些范围和 `src/camera-controls.js` 中的通道位置。取书时由 `src/person.js` 驱动 Blender 双手，阅读时 `src/paper-hands.js` 将同一模型渲染到两张透明画布并随信纸折叠，正文仍可选择和复制。运行 `node --test studio/test/*.mjs` 检查移动、避障、手势与手写留言。

## 修改模型

建模脚本使用 Blender 4.5 和 Cycles，长宽单位为米。用仓库根目录作为工作目录。在 macOS 上把 blender 命令替换为本机 Blender 可执行文件路径。以下示例的生成目录位于仓库外。

```sh
out="$(mktemp -d)"
blender -b --factory-startup -t 8 --python-exit-code 1 -P studio/model/studio.py -- "$out" --cpu
blender -b --factory-startup -t 8 --python-exit-code 1 -P studio/model/studio.py -- "$out" --person --cpu
node studio/model/pack.mjs "$out"
npm run bundle
```

在第一条 Blender 命令末尾加 `--draft` 可以快速检查构图。正式版把太阳、天光和室内间接光烘焙到 3072 像素的第二套 UV，发布时缩到 2048。房间和角色分别导出，浏览器运行时用手部和腿部各自的镜像实例。

如果还要把当前文章和显示器画面写入可编辑的 `.blend` 快照，在运行第一条 Blender 命令前执行以下两行。网页运行和常规 CI 都不依赖该可选组件。

```sh
npm install --prefix "$out" --no-save @napi-rs/canvas@0.1.80
NODE_PATH="$out/node_modules" node studio/model/prints.mjs "$out"
```

## 素材和许可

木材与海岸来自 Poly Haven 的 CC0 资源 [Wood Floor](https://polyhaven.com/a/wood_floor)、[Wood Table 001](https://polyhaven.com/a/wood_table_001) 和 [Cannon](https://polyhaven.com/a/cannon)。照片使用博客已有缩略图。其余模型由建模脚本生成，装帧和屏幕内容在 Canvas 2D 中绘制。Three.js 使用 [MIT 许可](THREE-LICENSE.txt)。
