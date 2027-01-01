# 构建与部署

[回到首页](../README.md) · [写作指南](writing.md) · [手机端说明](../android/README.md)

建议使用 Node.js 24 和 npm。以下命令从仓库根目录运行。首次构建前运行 `npm ci`，按锁文件安装前端依赖。GitHub 网页上传的脚本可能没有执行权限，本文统一通过 `bash` 启动。

## macOS

本次构建在 Apple 芯片 Mac 上完成，需要 Xcode 命令行工具和可用的 `/usr/bin/python3`。前端打包使用项目内的 `esbuild-wasm`。首次构建需要下载依赖。

```bash
npm ci
npm run build:mac
codesign --verify --deep --strict build/frock.app
open build/frock.app
```

脚本会重新生成图标、打包网页资源，编译主程序和两个辅助程序，最后在本机签名。分发包没有经过 Apple 公证。如果下载后系统阻止运行，可以选择从源码构建。

发布版支持从 Mac 唤起 frock 拍照。与外部计划应用联动的入口默认隐藏。自行维护兼容客户端时，可在本地设置 `mac/AndroidLink.swift` 中的 `plannerPackage` 后编译。日常配对和传照片无需这项配置。

## Linux

以 Debian / Ubuntu 为例，需要 Python 3、GTK 3、WebKitGTK 4.1。

```bash
sudo apt install python3-gi gir1.2-gtk-3.0 gir1.2-webkit2-4.1
npm run build
bash launch.sh
```

也可以用 `bash launch.sh "$HOME/Documents/Notes"` 打开已有项目。前端修改后重新运行 `npm run build`。

## Windows

打包脚本在 Linux 上运行。准备 Bash、unzip、ImageMagick 的 `convert`、NSIS、Electron Windows x64 ZIP 以及 Python amd64 嵌入式 ZIP。将两个 ZIP 的路径替换为实际文件。

```bash
bash windows/build.sh /path/to/electron-win32-x64.zip /path/to/python-embed-amd64.zip build
```

输出为 `build/frock-Setup-Windows-x64.exe`。脚本会把桌面文件服务和本机版本模块放进安装包。不要把签名材料加入仓库。

## Android

需要 JDK 21、Android SDK 34 和 Build Tools 34.0.0。初次为自己的发行版生成签名时运行 `bash android/build.sh --init-signing`，之后使用 `bash android/build.sh`。构建时下载并校验 ZXing。请自行保管签名目录，同一应用升级需要原来的签名。安装、配对与权限范围见[手机端说明](../android/README.md)。

## Web 账号白板

Web 版提供独立的账号白板。桌面项目不会自动传到这里。仅在本机试用时，准备 Python 3.12，创建管理员，再启动监听 `127.0.0.1:8080` 的服务。

```bash
npm run build:web
python3 server/app.py --create-admin admin
FROCK_COOKIE_SECURE=0 FROCK_OPEN_REGISTRATION=0 python3 server/app.py
```

打开 [本机白板](http://127.0.0.1:8080)。默认数据目录为 `server-data/`。上面的 Cookie 参数只用于本机 HTTP 预览。

需要 HTTPS 部署时，先让域名指向服务器，将 `FROCK_DOMAIN` 写入服务器上的 `.env`，然后执行以下命令。Compose 默认关闭公开注册。

```bash
docker compose build
docker compose run --rm app python server/app.py --create-admin admin
docker compose up -d
```

数据库位于 `frock-data` 数据卷，请单独备份。不要把真实域名配置、账号数据库、密钥、个人项目、草稿和签名文件提交到仓库。

## 测试

```bash
npm test
python3 -B -m unittest discover -s tests -p 'test_*.py'
```

手机收件箱集成测试在本机回环地址开启临时端口。使用临时项目验证保存冲突、笔记读写、图片和历史版本。此次验证覆盖 macOS 构建、界面和上述两套测试。其他平台提供源码和构建说明。
