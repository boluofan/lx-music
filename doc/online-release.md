# online 分支发版说明

本仓库采用双分支：

- `master`：只用于和上游保持同步，不承载本地定制发版。
- `online`：本地二次开发分支。**普通推送只同步代码，不会打包、不会发版。**

## 触发方式

`.github/workflows/release-online.yml` 文件名独立于上游的 `release.yml`，这样可以在 GitHub 仓库的 Actions 设置里单独禁用后者，避免 `master` 同步时触发两套构建。

只有推送符合 `v*-online*` 的 tag 才会构建 APK 并发 Release；也可以在 Actions 页面手动运行并填入已有 tag。

流程：

1. 检出 tag 指向的提交，校验 tag 与 `package.json` 版本一致；
2. 执行 `.github/actions/setup` 配置环境；
3. 使用仓库 Secrets 中的签名信息构建 release APK；
4. 上传构建产物到本次 Actions 运行；
5. 创建或更新 Release，上传 5 个 ABI 的 APK。

Release tag 就是推送的 tag，默认形如 `v1.9.4-online`；同版本重发可用 `v1.9.4-online.1`。

## 发版脚本

推荐用 `scripts/release-online.sh`，它会校验分支与工作区、生成 tag、推送 `online` 和 tag：

```bash
cd /c/dev/boluofan/00-StudioProjects/lx-music
./scripts/release-online.sh            # 生成 v<版本>-online
./scripts/release-online.sh 1          # 生成 v<版本>-online.1
```

脚本会先让你确认，再执行：

```bash
git push origin online
git tag -a v<版本>-online -m "online <版本>"
git push origin v<版本>-online
```

第一步不会触发构建；第三步推送 tag 后，GitHub Actions 的 **Build Online** 才会运行。

助手不会执行任何推送命令，以上都由你本人执行。

## 版本号说明

APK 版本完全由 `package.json` 决定：

- `version` → Android `versionName`，也是 APK 文件名里的 `v<版本>`
- `versionCode` → Android `versionCode`，决定系统是否识别为升级，必须递增

tag 里的 `online` 只是 GitHub Release 的命名标记，不会写进 APK。要改 APK 版本，请直接改 `package.json` 后再发版。

## 检测更新

应用内的更新检测已改为只读取本仓库，不再回落到上游或其他镜像：

1. 优先读取本仓库最新 Release 的 API；
2. 失败时依次读取 `online` 分支的 `publish/version.json`（GitHub raw 与 jsDelivr 镜像）。

下载链接固定指向本仓库的 Release，tag 为发布时的 `v<版本>-online`（含重发后缀时以版本信息里的 `tag` 为准）。

### 下载代理源

下载 APK 时内置了 4 个 GitHub 加速代理，按国内实测速度从快到慢排列：

1. `https://gh.monlor.com/`
2. `https://gh-proxy.org/`
3. `https://gh-proxy.com/`
4. `https://ghproxy.net/`

逻辑参考 `music-tv` 的 `UpdateRepository`：下载前并发用 Range 请求探测各源前 64KB，按可用性、历史稳定度、延迟排序，然后从最优源整包下载；某个源失败（网络错误或非 200/206 状态码）会自动切换到下一个，全部失败才提示错误。直连作为最后兜底。代理前缀只用于 `github.com` 的 Release 下载，不影响更新检查接口。

实测剔除了 `ghfast.top`（出现过 15 秒超时）。代理服务可用性会变化，源码顶部 `DOWNLOAD_PROXIES` 可随时调整顺序或替换。

发版工作流会在 Release 创建后把新版本写入 `online` 分支的 `publish/version.json` 并回写提交；该分支推送不会再次触发构建。

## GitHub 仓库设置

需要在仓库的 Settings → Secrets and variables → Actions 中配置以下 Secrets（与上游 `release.yml` 使用的名称一致）：

- `KEYSTORE_STORE_FILE_BASE64`
- `KEYSTORE_STORE_FILE`
- `KEYSTORE_KEY_ALIAS`
- `KEYSTORE_PASSWORD`
- `KEYSTORE_KEY_PASSWORD`

建议在 GitHub Actions 页面停用上游镜像工作流，只保留本分支工作流：

- 找到 **Build**（对应 `.github/workflows/release.yml`），停用该工作流；这样 `master` 同步时不会再构建、打 tag、发 Release。
- `publish-version-info.yml` 保持上游原样，未做代码改动。它监听任意 `release: published`，因此 `online` 的 Release 会正常向版本信息仓库发通知，这是预期行为。该通知不会构建上游 APK。

## 手动触发

如果 tag 已经推送但想重跑，可在 Actions 页面手动运行 **Build Online**，并填入已存在的 tag（必填）。

## 是否需要开发分支

不需要强制新建开发分支：普通推送 `online` 已经不会打包。是否另建 `online-dev` 只取决于你自己的代码管理习惯。
