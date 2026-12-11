# online 分支发版说明

本仓库采用双分支：

- `master`：只用于和上游保持同步，不承载本地定制发版。
- `online`：本地二次开发分支，推送后触发 APK 构建与 Release。

## 工作流

`.github/workflows/release-online.yml` 文件名独立于上游的 `release.yml`，这样可以在 GitHub 仓库的 Actions 设置里单独禁用后者，避免同一次推送触发两套构建。

触发方式：

- 向 `online` 分支推送；
- 或在 Actions 页面手动运行，并可选填入已存在的 tag。

流程：

1. 检出当前提交，执行 `.github/actions/setup` 配置环境；
2. 使用仓库 Secrets 中的签名信息构建 release APK；
3. 上传构建产物到本次 Actions 运行；
4. 创建或更新 Release，上传 5 个 ABI 的 APK；
5. Release tag 默认为 `v<package.json 版本>-online-<提交短哈希>`，与 `master` 上的 `v<版本>` 错开，不会覆盖上游 tag。

## GitHub 仓库设置

需要在仓库的 Settings → Secrets and variables → Actions 中配置以下 Secrets（与上游 `release.yml` 使用的名称一致）：

- `KEYSTORE_STORE_FILE_BASE64`
- `KEYSTORE_STORE_FILE`
- `KEYSTORE_KEY_ALIAS`
- `KEYSTORE_PASSWORD`
- `KEYSTORE_KEY_PASSWORD`

建议在 GitHub Actions 页面停用上游镜像工作流，只保留本分支工作流：

- 找到 **Build**（对应 `.github/workflows/release.yml`），停用该工作流；这样 `master` 同步时不会再构建、打 tag、发 Release。
- `publish-version-info.yml` 保持上游原样，未做代码改动。它监听任意 `release: published`，所以 `online` 的 Release 仍会向版本信息仓库发一次通知；该通知不会构建上游 APK。如果连这个通知也不想要，可以把 **Publish NPM Version Info** 工作流也一并停用，而不是改文件。

## 本地推送

用户确认改动无误后，由用户本人执行推送；助手不会执行任何推送命令。

```bash
git add .
git commit -m "构建: online 分支独立打包与发版工作流"
git push origin online
```

推送完成后，到 GitHub Actions 页面查看 **Build Online** 运行记录，APK 会同时出现在该次运行的 Artifacts 和对应 Release 中。
