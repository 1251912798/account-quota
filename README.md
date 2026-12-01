# 账号额度 · Orca 插件

在 [Orca](https://www.onorca.dev) 的状态栏实时显示代理网关当前账号的 **5h / 7d / Fable** 额度占用（绿 / 橙 / 红三色），在右侧栏面板里查看全部账号、切换主席位、浏览最近请求日志。

适用于与 qorz.cc 同款接口的代理网关：`/api/user/me`、`/api/user/probe`、`/api/user/select-slot`，Bearer SK 鉴权。

## 功能

- **状态栏**：`5h ▰▰▱▱▱ 45% · 7d ▰▱▱▱▱ 32% · Fable ▰▰▰▰▰ 92%`，每个窗口按自身占用着色（<50% 绿、50–79% 橙、≥80% 红）；末尾是档位标识（☆ Pro / ⚡ Max / 🚀 Ultra），点击打开面板并立即刷新。
- **面板**
  - 今日 Token / 累计 Token 统计卡（K / M / B / T 单位）。
  - 全部账号：三色进度条、重置倒计时与重置时刻、档位徽章、一键「设主席位」。
  - 最近请求：时间、模型、思考强度、缓存命中、折合官方价；悬停查看 token 明细。
  - 账号区与日志区之间可拖动调整高度。
- **额度提醒**：当前账号任一窗口升到 80% 以上、或回落到 50% 以下（窗口重置）时推送一次通知；已配对的 Orca 手机端同样会收到。

## 安装

在 Orca 里打开 设置 → 插件 搜索「账号额度」安装，或用 CLI：

```sh
orca plugin install 1251912798/account-quota
```

插件需要你批准以下权限：运行自己的 worker 进程、读写自己的设置、加密保存 SK、发送通知。

## 配置

一次配置一个代理：**主域名 + SK**。

### 方式一：面板

安装后点状态栏的「额度未配置」，在面板里填写主域名（如 `example.com`）和 SK，点「保存并刷新」。之后可以点面板右上角的齿轮修改。

### 方式二：让 Agent 配置

插件会监视 `~/.account-quota/import.json`。写入后 3 秒内被读取并**立即删除**，结果写在 `~/.account-quota/import.result.json`（不含 SK）。

```json
{ "baseUrl": "example.com", "sk": "sk-..." }
```

可以直接把下面这段提示词交给 Agent：

> 用 Orca CLI 安装插件 `1251912798/account-quota`：运行 `orca plugin install 1251912798/account-quota --json`，若返回 approval_required，就用它给出的 `--approve` 命令批准。然后把 `{"baseUrl":"<主域名>","sk":"<SK>"}` 写入 `~/.account-quota/import.json`，等待 5–30 秒后读取 `~/.account-quota/import.result.json`：`ok` 为 true 表示配置成功并已拉到数据，否则把 `error` 告诉我。

`baseUrl` 与 `sk` 必须同时给出，只给主域名会被拒绝（防止把已保存的 SK 引向别的地址）。

## 数据与安全

- SK 存在 Orca 的插件加密存储里，只由插件的 worker 读取，只发送给你配置的主域名，不会回传到面板。
- 主域名只接受 https（本机 localhost 除外）。
- 导入文件读取后立即删除；回执不含 SK。
- 插件不收集、不上传任何数据。

## 已知限制

- Orca 插件的状态栏项不能弹出浮层（官方需求 [#48088](https://github.com/stablyai/orca/issues/48088)），点击会在右侧栏打开面板。
- Orca 手机端不显示插件界面，只能收到额度提醒通知。
- 需要 Orca 1.4.274 或更高版本。

## 开发

```sh
orca plugin test .                 # 单元测试
npx -p typescript tsc -p .         # 类型检查
orca plugin dev load .             # 以开发目录加载
```

## 许可

[MIT](LICENSE)
