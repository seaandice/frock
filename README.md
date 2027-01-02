<div align="center">
  <h1><img src="docs/images/frock.png" width="54" align="absmiddle" alt="" /> frock</h1>
  <p><b>在同一个文件夹里写笔记、推公式、画电路。</b></p>
  <p>用 Markdown 记下推导，把想法铺在无限画布上，再把能继续编辑的图放回原文。</p>
  <p>
    <a href="https://github.com/seaandice/frock/releases"><img alt="Mac 1.1" src="https://img.shields.io/badge/macOS-1.1-3765BA?style=flat-square&amp;logo=apple" /></a>
    <img alt="Markdown and KaTeX" src="https://img.shields.io/badge/Markdown-KaTeX-7861B6?style=flat-square&amp;logo=markdown" />
    <img alt="Local first" src="https://img.shields.io/badge/Storage-Local%20first-267C70?style=flat-square" />
    <img alt="中文和英文" src="https://img.shields.io/badge/UI-中文%20%2F%20EN-545E71?style=flat-square" />
  </p>
  <p><b>简体中文</b> · <a href="README.en.md">English</a></p>
  <p>
    <b><a href="https://github.com/seaandice/frock/releases/latest">下载 Mac 版</a></b>　·　
    <a href="#quickstart">快速上手</a>　·　
    <a href="#gallery">功能预览</a>　·　
    <a href="examples/自由逻辑图">示例项目</a>　·　
    <a href="docs/build.md">构建与部署</a>
  </p>
  <a href="examples/自由逻辑图/半加器.md"><img src="docs/images/showcase.png" width="900" alt="frock 的半加器笔记。两路输入分别连接异或门和与门，在正文中直接显示电路图。" /></a>
  <p><sub>在一篇笔记里，从两个输入位追到和与进位。上图可在仓库中的示例项目里重现。</sub></p>
</div>

## frock 1.1 · Build 47

- **笔记字体**　同时按下 ⌘ 和 ⇧，松开两键后进入「写作外观 → 笔记字体」。搜索并预览本机字体，代码保留等宽排版。
- **文字批注**　⌘T 框选正文，⌘L 画下划线。在正文或画布按 ⌘Q，依次单击起点和终点。点箭头可以改颜色、方向和虚实。
- **代码与图表**　折叠代码块，缩放 Mermaid 图。写完代码或表格，点击下方空白处接着写。

[下载 1.1](https://github.com/seaandice/frock/releases/tag/v1.1) · [保留的 Build 34](https://github.com/seaandice/frock/releases/tag/build-34) · [写作指南](docs/writing.md)

<a id="quickstart"></a>
## 打开第一份笔记

1. **启动 frock**。Apple 芯片 Mac 可从 [Releases](https://github.com/seaandice/frock/releases) 下载压缩包。此版本只做了本地签名，未经 Apple 公证。也可以按[构建指南](docs/build.md)在本机编译。
2. **打开项目文件夹**。下载 [源码与示例 ZIP](https://github.com/seaandice/frock/archive/refs/heads/main.zip)，解压，在「文件 → 打开项目」选择 `examples/自由逻辑图`。
3. **动手改一处**。打开 `半加器.md`，拖动异或门，观察导线怎样转弯。切到 `知识卡片.canvas`，点击公式修改一个变量，按 <kbd>⌘</kbd> + <kbd>Enter</kbd> 返回正文。

> [!TIP]
> 在自己的笔记目录中也可以直接打开项目。桌面版按文件自动保存。复制项目时，请带上子文件夹中的图片、白板和表格子文档，这样换一台电脑也能找到它们。

<a id="gallery"></a>
## 同一个问题，三种读法

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/images/board.png"><img src="docs/images/board.png" alt="用四张卡片解释输入、求和、进位与输出" /></a>
      <h3>用卡片拆解思路</h3>
      <p>双击空白处创建卡片，用箭头表达关系。把求和与进位分成两条路径，缩小后看全局，选中卡片按 <kbd>F</kbd> 聚焦。</p>
    </td>
    <td width="50%" valign="top">
      <a href="docs/images/logic.png"><img src="docs/images/logic.png" alt="独立电路逻辑图，输入与输出沿直角线路连接" /></a>
      <h3>沿导线检查逻辑</h3>
      <p>从输入端拖线到逻辑门，同一侧可以接入多个箭头。移动节点时连线保持直角，双击导线可写上信号名。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/images/math.png"><img src="docs/images/math.png" alt="实时编辑下的积分、分式与多行对齐" /></a>
    </td>
    <td width="50%" valign="top">
      <h3>把推导写回 Markdown</h3>
      <p>在卡片或实时编辑中输入 <code>$x^2$</code>。独立公式另起一行输入 <code>$$</code> 后按回车，点击排版好的公式即可修改源码。</p>
      <p>公式由 KaTeX 在本地渲染。试试<a href="examples/自由逻辑图/公式笔记.md">曲线下的面积</a>，从求和一步步写到定积分。</p>
    </td>
  </tr>
</table>

## 日常写作

| 想做的事 | 在 frock 中 |
| --- | --- |
| 从文字跳到图 | 在笔记的「插入」菜单选白板或电路图。可以新建图，也可以引用项目中已有的画布。 |
| 标出一段推理 | 选中文字，用方框或波浪线标注，再用箭头指向另一段文字或彩色批注框。[查看示例](examples/批注连线/半加器.md) |
| 整理资料 | 粘贴图片，编辑表格，将单元格展开成子文档。按 <kbd>⌘</kbd> + <kbd>/</kbd> 查看 Markdown 源码。 |
| 恢复早期内容 | 从「… → 本机版本与副本」查看历史，另存副本后对照修改。 |
| 让 AI 起草电路 | 在设置中连接自己的模型，点画布右上角的 AI，说明输入、输出和门类型。检查预览，再决定是否应用。 |

[写作与画布指南](docs/writing.md) · [Android 拍照与传输](android/README.md) · [反馈问题](https://github.com/seaandice/frock/issues)

## 数据与隐私

- **桌面版可以离线写作。** 笔记保存在 `.md` 文件中，白板使用 `.canvas`，电路图使用 `.logic.canvas`。嵌入图保留相对路径，修改同一份图会影响引用它的笔记。
- **AI 按需开启。** 仓库不附带个人密钥。使用 AI 时，问题、所选的上下文或照片会发送给所配置的服务。提交前请检查内容。
- **手机共享由你开启。** Mac 的「新建 → 手机收件箱」可选择访问范围。扫码后可以把新笔记存入项目，接收窗口默认 30 分钟。手机端添加的是新文件，不提供双向同步。

## 从源码运行

在已安装 Node.js 24、npm、Xcode 命令行工具和 Python 3 的 Mac 上运行以下命令。

```bash
git clone https://github.com/seaandice/frock.git
cd frock
npm ci
npm run build:mac
open build/frock.app
```

| 平台 | 入口 |
| --- | --- |
| macOS | [桌面应用](mac/) · 本次已验证 Apple 芯片版 |
| Linux / Windows | [Linux 启动脚本](launch.sh) · [Windows 打包脚本](windows/build.sh) |
| Android | [拍照、配对与新建笔记](android/) |
| Web | [自托管账号白板](server/) · 独立服务，不读取桌面项目目录 |

[各平台依赖、构建与测试](docs/build.md) · [版本说明](https://github.com/seaandice/frock/releases)

<div align="center"><sub>Built with React · CodeMirror · Milkdown · KaTeX · Mermaid</sub></div>
