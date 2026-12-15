<p align="center"><img width="160" src="doc/images/icon.png" alt="LX Music"></p>

<h1 align="center">LX Music 移动版（本仓库定制版）</h1>

<p align="center">
  <a href="https://github.com/boluofan/lx-music/releases"><img src="https://img.shields.io/github/v/release/boluofan/lx-music" alt="最新版本"></a>
  <a href="https://github.com/boluofan/lx-music/actions/workflows/release-online.yml"><img src="https://github.com/boluofan/lx-music/actions/workflows/release-online.yml/badge.svg" alt="构建状态"></a>
  <a href="https://github.com/boluofan/lx-music/blob/online/package.json"><img src="https://img.shields.io/github/package-json/v/boluofan/lx-music/online" alt="online 分支版本"></a>
</p>

<p align="center">基于 LX Music 移动版二次开发，面向国内网络环境与在线音源使用做了针对性增强。</p>

## 本项目特色

本版本在上游能力之上只做加法，重点解决几个实际使用中的痛点：

### lxserver 在线音源

- 在「设置 → 基本设置 → 自定义源」中直接选择 **lxserver** 即可播放在线音乐，**无需导入、更新 JS 插件**。
- 填写服务地址与 Token 后点「测试连接」即可校验，并反查显示当前登录用户名；连接状态在配置弹窗内实时可见。
- 地址或 Token 变更且正在使用该模式时会自动重新校验并刷新鉴权；未通过校验时不会启用该选项，避免配置错误导致播放失败。
- 播放地址由服务端解析，搜索、歌单、排行榜等数据类能力与歌词仍走内置实现，兼顾稳定与兼容。
- 覆盖 `kw` / `kg` / `tx` / `wy` / `mg` 五个音源，支持 `128k` / `320k` / `flac` / `flac24bit` 四档音质。
- 服务端采用参考项目 [lxserver](https://github.com/XCQ0607/lxserver)，可自行部署；本客户端只按约定地址与 Token 接入，不内置服务端。

### 更新与下载只认本仓库

- 应用内检测更新只读本仓库：优先最新 Release 接口，失败时回落到 `online` 分支的 `publish/version.json`（GitHub raw 与 jsDelivr 镜像），不再读取上游仓库或其他镜像。
- APK 下载地址固定指向本仓库 Release，版本标签随版本信息读取。
- 下载前并发探测多个 GitHub 加速代理，按可用性与延迟择优；单个源失败会自动切换下一个，全部失败再走直连兜底，国内下载更快更稳。

### 独立的构建与发版流程

- `online` 为本地定制分支，**普通推送只同步代码，不打包、不发版**；只有推送 `v*-online*` 标签才触发带签名的 APK 构建与 Release。
- 发版脚本 `scripts/release-online.sh` 会校验分支与工作区，再生成标签并给出推送命令。
- 每次发版上传 5 个 ABI 的 APK，并自动回写版本信息。详见 [online 分支发版说明](doc/online-release.md)。

## 下载

前往 [GitHub Releases](https://github.com/boluofan/lx-music/releases) 下载对应 ABI 的 APK。

## 使用提示

- 本软件的默认设置与交互不以新手友好为目标，使用前建议先按自己的喜好浏览一遍设置。
- 在线播放需在「设置 → 基本设置 → 自定义源」中选择音源；使用 lxserver 时按上文配置地址与 Token 并测试连接。
- 软件变动见[更新日志](CHANGELOG.md)。

## 项目协议

本项目基于 [Apache License 2.0](LICENSE) 许可证发行，以下协议是对 Apache License 2.0 的补充，如有冲突，以以下协议为准。

*词语约定：本协议中的“本项目”指本仓库的 LX Music 移动版定制版；“使用者”指签署本协议的使用者；“官方音乐平台”指 `kw` / `kg` / `tx` / `wy` / `mg` 等内置音源对应的官方平台统称；“版权数据”指包括但不限于图像、音频、名字等在内、由他人拥有所属版权的数据。*

### 一、数据来源

1.1 本项目各官方平台的在线数据来源原理是从其公开服务器中拉取数据（与未登录状态在官方平台获取的数据相同），经过简单筛选与合并后展示，因此本项目不对数据的合法性、准确性负责。

1.2 本项目本身没有获取某个音频数据的能力，使用的在线音频数据来源来自软件设置内「自定义源」所选择的「源」返回的在线链接。例如播放某首歌，本项目所做的只是将歌曲名、艺术家等信息传递给「源」，若「源」返回了一个链接，本项目即认为这就是该歌曲的音频数据并使用，无法校验其正确性，因此使用中可能出现期望播放的音频与实际不符或无法播放的问题。

1.3 本项目的非官方平台数据（例如「我的列表」内的列表）来自使用者本地系统或其连接的同步服务，本项目不对这些数据的合法性、准确性负责。

### 二、版权数据

2.1 使用本项目的过程中可能会产生版权数据。对于这些版权数据，本项目不拥有其所有权。为避免侵权，使用者务必在 **24 小时内** 清除使用本项目过程中产生的版权数据。

### 三、音乐平台别名

3.1 本项目内的官方音乐平台别名是本项目对其的一个称呼，不包含恶意。如果官方音乐平台觉得不妥，可通过 Issue 联系本项目更改或移除。

### 四、资源使用

4.1 本项目内使用的部分资源（包括但不限于字体、图片等）来源于互联网。如出现侵权可通过 Issue 联系本项目移除。

### 五、免责声明

5.1 由于使用本项目产生的，以及由于本协议或由于使用、无法使用本项目而引起的任何性质的直接、间接、特殊、偶然或结果性损害（包括但不限于商誉损失、停工、计算机故障或故障引起的损害赔偿，或任何其他商业损害或损失），由使用者负责。

### 六、使用限制

6.1 本项目完全免费，且开源发布于 GitHub 面向全世界用户作技术学习交流之用。本项目不对项目内技术可能存在违反当地法律法规的行为作保证。

6.2 **禁止在违反当地法律法规的情况下使用本项目。** 使用者在明知或不知当地法律法规不允许的情况下使用本项目所造成的任何违法违规行为由使用者承担，本项目不承担由此造成的任何直接、间接、特殊、偶然或结果性责任。

### 七、版权保护

7.1 音乐平台不易，请尊重版权，支持正版。

### 八、非商业性质

8.1 本项目仅用于对技术可行性的探索及研究，不接受任何商业（包括但不限于广告等）合作及捐赠。

### 九、接受协议

9.1 若你使用了本项目，即代表你接受本协议。

如有疑问，请到本项目 [Issue](https://github.com/boluofan/lx-music/issues) 反馈。

## 致谢

本项目基于 [LX Music 移动版](https://github.com/lyswhut/lx-music-mobile) 二次开发，向其作者 lyswhut 及所有上游贡献者致以敬意——正是上游扎实的播放器、主题与同步能力，让本项目得以专注于在线音源与国内网络体验的增强。

在线音源的服务端方案参考了 [lxserver](https://github.com/XCQ0607/lxserver)，其同步协议、音源脚本调用与播放地址解析为本项目的接入提供了重要参照，谨向作者 XCQ0607 及所有贡献者致谢。

## 相关链接

- 项目仓库：<https://github.com/boluofan/lx-music>
- 问题反馈：<https://github.com/boluofan/lx-music/issues>
- 版本下载：<https://github.com/boluofan/lx-music/releases>
- 发版说明：[doc/online-release.md](doc/online-release.md)
