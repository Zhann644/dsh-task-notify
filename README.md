# dsh-task-notify

DSH 任务状态的**系统通知**插件。通知在浏览器里创建，通过浏览器调用操作系统的通知中心；声音、横幅、通知中心留存都由操作系统决定。插件不在 DSH 页面里发 toast、横幅或状态条，正常运行时页面 UI 侵入为零。

> 这是给“客户端和服务器不在同一台机器”的场景做的：服务端不执行 `notify-send` / `osascript` / PowerShell，只有正在看页面的浏览器知道通知应该出现在哪台电脑上。

## 通知时机

| 状态 | 触发条件 | 通知标题 |
| --- | --- | --- |
| 任务完成 | 当前会话从 running 变为 idle，且本轮 `turn/end` 原因为 `completed` | `DSH · 任务完成` |
| 任务中断 | `turn/end` 原因为 `aborted`（用户停止）、`error`、`max-tokens` 或 `interrupted` | `DSH · 任务中断` |
| 等待审批 | 出现新的 approval pending interaction | `DSH · 等待审批` |
| 等待回答 | 出现新的 question / plan-review pending interaction | `DSH · 等待回答` |

通知正文包含会话标题；完成和中断会带最后一条助手回复或错误原因，审批会带工具名和审批理由。通知使用 `tag` 合并同一会话的同类通知，审批/回答使用 `requireInteraction` 尽量保持在通知中心。

## 最低页面侵入

- 正常运行时只注册一个 `shell.overlay` 条目，组件返回 `null`，页面上看不到任何东西。
- 任务状态只通过系统通知表达，不使用页面内 toast。
- 唯一会出现在页面里的东西，是通知不可用时的 DSH 原生 `Modal` 警告。

## 测试页

插件内置一个只在测试入口出现时渲染的测试页，用真实权限门和真实 `Notification` 构造函数发送四类系统通知，并可以预览 DSH 原生警告弹窗。

有三个入口：

1. **页面右下角“通知测试”按钮**（localhost/127.0.0.1 总会显示；其他地址在通知权限尚未授予时显示）。
2. 快捷键 `Ctrl+Alt+Shift+T`（macOS 为 `Cmd+Option+Shift+T`）。
3. 输入 `/task-notify-test` 命令。

也可以直接打开 URL：

```text
http://127.0.0.1:3080/?task-notify-test=1
```

或 hash 形式：

```text
http://127.0.0.1:3080/#task-notify-test
```

测试页提供：

- 任务完成 / 任务中断 / 等待审批 / 等待回答 四条测试系统通知；
- 当前通知权限、是否安全上下文；
- “请求通知权限”“重新检测”；
- 模拟“不支持 / 非安全连接 / 权限拒绝 / 发送失败”四种原生警告弹窗。

这个页面不会出现在正常导航里；关闭测试页会移除 query 参数。测试页和正常通知走同一条 `NotificationDispatcher` 路径，所以能真实检查操作系统的显示和声音。

如果页面右下角没有按钮、快捷键没有反应，并且浏览器控制台没有 `[dsh-task-notify] client loaded`，说明浏览器端插件没有加载；先强制刷新（`Ctrl+Shift+R`），再检查 DSH 的插件页面是否启用了 `dsh-task-notify`。

## 通知不可用时的警告

以下情况会在**打开页面时**弹出 DSH 原生弹窗（`@deepseek-ai/dsh-client-ui-primitives` 的 `Modal` + `Button`）：

- 浏览器没有 `Notification` API；
- 页面不是安全上下文（不是 HTTPS，也不是 localhost）；
- 浏览器已把本站通知权限设为“阻止”；
- 请求权限失败，或浏览器拒绝创建通知。

弹窗只说明原因和影响，不会在页面里补发任务状态。

### 重要：安全上下文

浏览器只允许 **HTTPS** 或 **localhost** 页面发送系统通知。通过局域网地址（例如 `http://192.168.1.24:3080`）访问时，页面不是安全上下文，插件会按设计弹出“系统通知需要安全连接”的原生警告，并且不会发送系统通知。这是浏览器安全限制，不是插件可以绕过的。

在客户端和服务器分开的机器上，常用的解决办法：

- 用 SSH 隧道把服务端端口映射到客户端本机：`ssh -L 3080:127.0.0.1:3080 user@server`，然后打开 `http://localhost:3080`；
- 或者用反向代理给 DSH 配 HTTPS；
- 临时测试可用 Chromium 的 `--unsafely-treat-insecure-origin-as-secure=http://192.168.1.24:3080` 启动参数（只建议临时使用）。

## 权限流程

1. 页面加载时如果权限是 `default`，插件尝试请求一次通知权限；多数浏览器会要求用户手势。
2. 如果浏览器忽略了这次请求，插件会在页面第一次 `pointerdown` / `keydown` 时再次请求。
3. `granted` 后不再打扰用户。
4. `denied`、非安全上下文、API 缺失时显示原生警告弹窗。
5. 弹窗里的“重新检测”会重新检查权限；权限在浏览器站点设置里改过后也可以用。

浏览器通知权限是站点级设置，和 DSH 账号、会话无关。

## 安装到当前 web profile

插件已经包含构建好的 `lib/index.js` 和 `lib/client.js`，安装时不需要再构建。

```bash
cd ~/.dsh/profiles/web
pnpm add link:/home/zhann/dsh-ori-ops/dsh-task-notify
```

然后把 bundle 加进该 profile 的 `package.json`：

```json
{
  "dsh": {
    "profile": {
      "bundles": [
        "@deepseek-ai/dsh-base",
        "@deepseek-ai/dsh-web-app",
        "dsh-task-notify"
      ]
    }
  }
}
```

也可以用 DSH 的插件管理：

```bash
dsh plugin --profile web add link:/home/zhann/dsh-ori-ops/dsh-task-notify
```

然后在 Plugins 页面启用 `dsh-task-notify`。启用后重启 DSH Web（或按插件管理器的提示重载），再强制刷新页面。

## 卸载

```bash
cd ~/.dsh/profiles/web
pnpm remove dsh-task-notify
```

同时从 `dsh.profile.bundles` 中删掉 `dsh-task-notify`，然后重启 / 刷新。

## 开发

```bash
cd /home/zhann/dsh-ori-ops/dsh-task-notify
npm install        # 只需要构建依赖
npm run typecheck
npm run build
```

`lib/` 是构建产物：Host 半是空 ESM 模块，浏览器半通过 DSH Web 的 `__ModuleLoader__` 包装，React 和 DSH primitives 由页面运行时提供，不重复打包。

## 结构

```text
src/index.ts                 Host 空实现（通知只能在浏览器发）
src/client/index.tsx         注册 shell.overlay，装配权限门和状态监听
src/client/permissions.ts    Notification 权限、构造函数、失败警告
src/client/dispatcher.ts     真实通知和测试页共用的发送路径
src/client/test-page.tsx     URL 参数触发的系统通知测试页
src/client/controller.ts     sessionStatus diff：完成/中断/审批/回答
src/client/core.ts           turn/end 原因解析、最后回复提取（纯逻辑）
src/client/copy.ts           中英文通知与弹窗文案
src/client/overlay.tsx       唯一的页面 UI：原生 Modal 警告
```

## 限制

- 页面必须保持打开；系统通知来自这个页面，不是推送服务。关闭标签页后不会再收到通知。
- 部分移动浏览器不允许页面直接 `new Notification(...)`（必须走 Service Worker 推送），此时会显示“系统通知发送失败”的原生警告。
- 系统勿扰模式、浏览器通知设置、操作系统通知权限都可能吞掉通知；插件无法读取这些状态。
- 默认不为 `origin: "subagent"` 的子会话发通知，避免子任务完成时刷屏。
- 通知文案跟随浏览器语言：中文环境用中文，其他环境用英文。
- 插件不提供设置页、不改 DSH 布局、不注册工具、不开 HTTP 路由。
