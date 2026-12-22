# 拾光

拾光是一个本地优先的个人工作台。把灵感、文档和语音放在一起，从中挑出值得验证的想法，安排到日历里。花了多少钱、做完了什么、下一步怎么走，都能回头查。

![拾光操作演示：查看月历、添加和勾选待办、写复盘、记录灵感、查看收支](./artifacts/shiguang-demo.gif)

[查看高清日历截图](./artifacts/shiguang-calendar.png) · [启动与使用](./docs/22-operation-guide.md) · [接口协议](./docs/26-contract-governance-implementation.md)

## 从一条观察开始

假设你发现几家小店都在手抄预约信息。先记一句观察，再把访谈纪要和整理过的表格放进「记录」。

1. 在「整理记录」选择 1–5 条相关材料，选「需求草案」或「项目方案」。可以写下想验证的问题，例如“店主每周要花多少时间核对预约？”
2. 手动填写或让 AI 起草目标用户、痛点与证据、最小可用版本、验证办法和下一步。保存后可以沿来源找到原始记录。
3. 想继续讨论时，先预览导出内容，再复制给 GPT 或下载 Markdown。已有对话在「搭子」里。
4. 在「日历」选一天，写下“约两位店主试用预约表”。完成后打勾，把反馈写进每日复盘。复盘也会出现在记录中。

点待办文字就能修改，按回车或点 ✓ 保存，按 Esc 或点 × 取消。选中过去的日期，也能修正当天的文字和完成状态。未完成的待办仍按原规则顺延。

## 随手记账

在「记账」录入单笔收支，或用「AI 一键记账」导入微信、支付宝账单。可确认的交易自动入账，疑似重复、异常和分类不明的行留在批次里核对。统计按已入账的交易计算。

服务端设置 `TYPESAFE_API_KEY` 后重启即可使用 [TypeSafe Jev](https://docs.typesafe.ai/primitives/choice)。默认模型为 `jev-latest`，可通过 `ACCOUNTING_JEV_MODEL` 指定。分类会把收支方向和交易描述发给 TypeSafe。描述可能包含商户或个人信息。没有配置密钥时，使用已有的 AI 分类配置，也可以手动核对。

## 启动

需要 Git、Node.js 24 及以上版本和 npm。Windows 使用 WSL 运行服务。

```bash
git clone --recurse-submodules https://github.com/TU-U/personal-agent-xiaojiu.git
cd personal-agent-xiaojiu
bash scripts/start.sh
```

Windows 已配置好 WSL 环境后，也可以双击根目录的 **启动拾光.cmd**。首次启动会安装依赖并构建界面。打开 [本地拾光](http://localhost:4317)，首次进入演示空间后可在设置里修改访问口令。

### 更新已有安装

先在设置里做完整备份。更新代码后执行以下命令，再重启服务。沿用原来的数据目录，默认是 `.data/`，自定义路径由 `DATA_DIR` 指定。数据库、附件、原账单和本机密钥都应保存在本机。

```bash
git submodule update --init --recursive
npm ci
npm run build
```

## 开发

前端使用 React、TypeScript 和 Vite，后端使用 Express 和 SQLite。文件解析交给后台任务处理。`contracts/` 子模块维护接口定义及生成文件，本地协议 0.4.0 共覆盖 160 个操作，其中 157 个现行、3 个退役。

| 命令 | 用途 |
| --- | --- |
| `npm run dev:web` | 在 5173 端口预览前端，复用 4317 后台 |
| `npm run contracts:check` | 核对接口定义与路由 |
| `npm test` | 运行服务端和数据层测试，部分测试需要 Redis |
| `npx playwright install chromium` | 安装浏览器测试依赖 |
| `npm run test:e2e` | 使用临时数据目录运行桌面和移动端浏览器测试 |

[桌面小九](./docs/28-desktop-xiaojiu-implementation.md) · [服务端模块](./docs/23-server-module-refactor.md) · [数据一致性](./server/consistency/README.md)
