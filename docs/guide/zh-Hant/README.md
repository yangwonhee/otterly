<p align="center"><img src="../../../assets/otter/idle.png" width="96" alt=""></p>

# Otterly 使用說明

[한국어](../ko/README.md) · [English](../en/README.md) · [简体中文](../zh-Hans/README.md) · [繁體中文](../zh-Hant/README.md)

Otterly 是一支用語音操作 Mac 的小水獺麥克風。你的語音會**在本機由 Moonshine 直接轉寫**，簡短指令大約 0.1 秒就變成文字，只有文字會傳送給模型。不上傳音訊，所以比語音模型便宜得多，語音辨識本身完全免費。

## 1. 下載並執行

需要 [Node.js](https://nodejs.org) 22.13 以上版本和 [Git](https://git-scm.com)。在終端機中執行：

```bash
git clone https://github.com/yangwonhee/otterly.git
cd otterly
npm install
npm start
```

第一次說話時，Otterly 會下載一次對應語言的 Moonshine 模型並存在本機。若需要放進「應用程式」資料夾的 App，執行 `npm run dist`（未經程式碼簽署）。

## 2. 選擇語言

首次啟動時先選擇語言。Otterly 會用這種語言顯示介面、聆聽並回答。

<img src="01-language.png" width="520" alt="選擇語言">

## 3. 連線

在**服務**中選擇模型：

- **ChatGPT 方案 · Codex**：使用你現有的 ChatGPT 訂閱。需先登入 [Codex CLI](https://github.com/openai/codex)。
- **Claude**：執行 `ant auth login`，或填入 Anthropic API 金鑰。

**本機語音辨識**預設開啟，建議保持開啟：更快、更省錢，說的話會即時顯示在選單列。環境吵雜時，請開啟**依環境噪音自動調整語音偵測**。

<img src="02-connection.png" width="520" alt="連線設定">

## 4. 允許權限

允許以下三項權限，全部顯示「已就緒」就能開始。

- **輔助使用**：用於點擊與輸入。
- **螢幕錄製**：用於查看螢幕。
- **麥克風**：用於聽你說話。

<img src="03-permissions.png" width="520" alt="權限">

## 5. 跟著簡短導覽

螢幕上只會浮著一支水獺麥克風。第一次使用時會有三步導覽。

<img src="05-tour.png" width="320" alt="首次導覽">

## 6. 用語音操作

- **按一下麥克風，直接說。**例如：「打開 Safari 搜尋天氣」。再按一下停止。
- 辨識到的文字和正在做的事會顯示在**選單列**。
- 每個階段都有木琴提示音：開始是 do，每一步是 re，完成是 mi，出問題是 sol。
- 工作時水獺會動起來。
- 可以**拖曳**麥克風到任何位置。

滑鼠移到麥克風上會出現**水獺按鈕**（對話紀錄）和**設定**。

<img src="06-mic.png" width="200" alt="滑鼠懸停時的麥克風">

## 7. 用文字輸入

按 **Ctrl + Space** 開啟輸入框。

<img src="07-typing.png" width="360" alt="輸入框">

## 8. 回覆與對話紀錄

- 回覆會顯示在對話泡泡裡，表格、清單和程式碼都會正確顯示。
- 回覆越長停留越久，滑鼠懸停時不會消失。

<img src="08-reply.png" width="320" alt="含表格的回覆泡泡">

**點擊水獺**可以重新查看全部對話。紀錄只存在本機。

<img src="09-history.png" width="400" alt="對話紀錄">

## 9. 讓它記住你

說一次，例如「Rex 指的是 Rex 應用程式」或「我比較喜歡 Safari」，Otterly 在之後的對話也會記得。

- 同一主題會更新為最新內容，重複的內容會合併整理。
- 可在**設定 → 偏好設定 → Otterly 記得的關於你的事**中逐行查看、修改或刪除。
- 不會記住密碼與驗證碼。

<img src="04-preferences.png" width="520" alt="偏好設定">

## 停止與快捷鍵

| 想做的事   | 方法                                       |
| ---------- | ------------------------------------------ |
| 停止任務   | 工作時按 **Esc**（移動滑鼠或打字也會暫停） |
| 開啟輸入框 | **Ctrl + Space**                           |
| 移動麥克風 | 拖曳它                                     |
| 結束       | 設定 → 偏好設定底部的**結束**              |

## 支援的語言

本機 Moonshine 聽得懂英語、韓語、日語、中文、阿拉伯語和法語。介面提供英文、韓文、簡體中文和繁體中文。
