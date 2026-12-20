# Planwise NAS 0.5.8 Preview

[首次安裝與管理員密碼](INSTALL.md) · [舊版更新、資料保存和回退](UPGRADE.md) · [根目錄 Compose](../compose.yaml)

本分支 `feature/planwise-v1` 針對 fnOS x86-64，使用完整原始碼在 NAS 建置。每個帳號一張表，同帳號跨電腦、手機瀏覽器和 NAS APK 查閱及更新。局域網或 ZeroTier 存取，預設埠 9473。全新安裝須在容器建立管理員，其他人使用一次性邀請碼註冊。

## 使用方式

- 任務地圖依緊急度及重要程度放置任務。寬度超過 700 CSS 像素顯示標題，長標題可懸停或點開查看。窄屏顯示圓點，左右拖動調整重要度。長期目標按投入時間填色。
- 「記錄時間」與「標記完成」獨立。用完預計工時會詢問是否完成，可追加工時。點開時間表上的一段工作，可從尾端拆出半小時、一小時或兩小時，也可合併相連時段。
- 「時間表」預設七天，點日期可看單日。「總覽」可看今日餘量、尚未排入的工作及前移建議。建議未確認前，可繼續操作原時段。固定事項鎖定，可移除單次或整個系列。
- 「事項與設定」管理課程、私人時間、語言、匯入匯出與密碼。管理員另有邀請碼管理。每 15 秒及回到頁面時檢查更新，過期版本會被拒絕以免覆蓋其他裝置的修改。

## 離線、帳號與儲存

離線只查看，不修改、不排隊提交。最近快照存於當前網站 localStorage，不含密碼、session cookie、CSRF token 或邀請碼管理資料；重連取得最新資料才允許修改。線上登出／登入失效會清除快取，已匯出的 HTML 須自行保管。

LAN HTTP 瀏覽器關閉後重新離線開啟，請用下載的唯讀 HTML 或 NAS APK。HTTPS／localhost 可用 Service Worker 快取介面，帳號 API 不經此快取。本 Compose 沒有 HTTPS 反向代理。

SQLite 僅由 NAS 本地服務存取，不透過 SMB 給裝置開檔。`/data/planwise.sqlite3` 儲存帳號、session、每帳號 JSON 狀態。交易內檢查版本與儲存；匯入保留最近 10 份原資料，完整備份用 `nas.manage backup-db`。

scrypt 雜湊、HttpOnly／SameSite=Strict cookie、CSRF、同來源檢查與登入／註冊限流；session 7 天。邀請碼隨機產生，資料庫只存 SHA-256，原碼只在產生時回傳，不寫入快取。註冊與消耗邀請碼在同一交易執行，即使傳入管理員欄位也只會建立一般帳號。LAN HTTP cookie 不加 Secure，只用於可信 LAN／ZeroTier；NAS 主機管理者可讀資料庫，並非端對端加密。

## Android 和服務端

NAS APK 的套件為 `hk.planwise.nas`，版本 `0.5.8-nas-preview`，versionCode 5，Android 8+，建議更新系統 WebView。設定 JDK 17 或 21 的 `JAVA_HOME` 和 Android SDK 36 的 `ANDROID_HOME`，安裝 Build Tools 36.0.0，在專案根目錄執行 `bash nas/android/build-apk.sh`。輸出為 `output/nas/Planwise-NAS-0.5.8-preview.apk`。自行建置的預覽版使用本機簽署環境，覆蓋安裝需要相同憑證。

NAS APK 內置 `nas/static/` 介面，更新 Docker 後，電腦重新整理，APK 要另外覆蓋安裝。本地 Android 使用 `hk.planwise.app`，資料分開保存。共用排程規則在根目錄，NAS 服務入口為 `nas/application.py`，動作分派與儲存分別在 `nas/domain.py` 和 `nas/database.py`。

## 驗證

在根目錄安裝 `nas/requirements.txt` 後執行以下命令。最後一行需要 Playwright 和 Chromium。兩個瀏覽器測試各自使用臨時資料和 localhost，測試不連線到實際 NAS。

```sh
python -m unittest discover -v
node --test nas/test_client.cjs
node --check nas/static/ui.js
node --check nas/static/panels.js
node --test android/tests/mobile.cjs nas/test_layout.cjs
```

Docker 持久化及升級檢查見 [NAS workflow](../.github/workflows/nas-check.yml)。[舊版驗證紀錄](TESTING.md)僅適用於標示的歷史版本。
