<p align="center"><img src="../../../assets/otter/idle.png" width="96" alt=""></p>

# Otterly 使用指南

[한국어](../ko/README.md) · [English](../en/README.md) · [简体中文](../zh-Hans/README.md) · [繁體中文](../zh-Hant/README.md)

Otterly 是一个用语音操作 Mac 的小水獭麦克风。你的语音会**在本机由 Moonshine 直接转写**，简短指令大约 0.1 秒就变成文字，只有文字会发送给模型。不上传音频，所以比语音模型便宜得多，语音识别本身完全免费。

## 1. 下载并运行

需要 [Node.js](https://nodejs.org) 22.13 或更高版本和 [Git](https://git-scm.com)。在终端中运行：

```bash
git clone https://github.com/yangwonhee/otterly.git
cd otterly
npm install
npm start
```

第一次说话时，Otterly 会下载一次对应语言的 Moonshine 模型并保存在本机。如需放进"应用程序"文件夹的 App，运行 `npm run dist`（未经代码签名）。

## 2. 选择语言

首次启动时先选择语言。Otterly 会用这种语言显示界面、聆听并回答。

<img src="01-language.png" width="520" alt="选择语言">

## 3. 连接

在**服务**中选择模型：

- **ChatGPT 套餐 · Codex**：使用你现有的 ChatGPT 订阅。需先登录 [Codex CLI](https://github.com/openai/codex)。
- **Claude**：运行 `ant auth login`，或填入 Anthropic API 密钥。

**本机语音识别**默认开启，建议保持开启：更快、更省钱，说的话会实时显示在菜单栏。环境嘈杂时，请打开**根据环境噪音自动调整语音检测**。

<img src="02-connection.png" width="520" alt="连接设置">

## 4. 允许权限

允许以下三项权限，全部显示"已就绪"即可开始。

- **辅助功能**：用于点击和输入。
- **屏幕录制**：用于查看屏幕。
- **麦克风**：用于听你说话。

<img src="03-permissions.png" width="520" alt="权限">

## 5. 跟随简短引导

屏幕上只会浮着一个水獭麦克风。第一次使用时会有三步引导。

<img src="05-tour.png" width="320" alt="首次引导">

## 6. 用语音操作

- **点一下麦克风，直接说。**例如："打开 Safari 搜索天气"。再点一下停止。
- 识别到的文字和正在做的事会显示在**菜单栏**。
- 每个阶段都有木琴提示音：开始是 do，每一步是 re，完成是 mi，出问题是 sol。
- 工作时水獭会动起来。
- 可以**拖动**麦克风到任意位置。

鼠标移到麦克风上会出现**水獭按钮**（对话记录）和**设置**。

<img src="06-mic.png" width="200" alt="悬停时的麦克风">

## 7. 用文字输入

按 **Ctrl + Space** 打开输入框。

<img src="07-typing.png" width="360" alt="输入框">

## 8. 回复与对话记录

- 回复显示在对话气泡里，表格、列表和代码都会正确显示。
- 回复越长停留越久，鼠标悬停时不会消失。

<img src="08-reply.png" width="320" alt="带表格的回复气泡">

**点击水獭**可以重新查看全部对话。记录只保存在本机。

<img src="09-history.png" width="400" alt="对话记录">

## 9. 让它记住你

说一次，比如"Rex 指的是 Rex 应用"或"我更喜欢 Safari"，Otterly 在之后的对话里也会记得。

- 同一主题会更新为最新内容，重复的内容会合并整理。
- 可在**设置 → 偏好设置 → Otterly 记住的关于你的事**中逐行查看、修改或删除。
- 不会记住密码和验证码。

<img src="04-preferences.png" width="520" alt="偏好设置">

## 停止与快捷键

| 想做的事   | 方法                                       |
| ---------- | ------------------------------------------ |
| 停止任务   | 工作时按 **Esc**（移动鼠标或打字也会暂停） |
| 打开输入框 | **Ctrl + Space**                           |
| 移动麦克风 | 拖动它                                     |
| 退出       | 设置 → 偏好设置底部的**退出**              |

## 支持的语言

本机 Moonshine 可以听懂英语、韩语、日语、中文、阿拉伯语和法语。界面提供英文、韩文、简体中文和繁体中文。
