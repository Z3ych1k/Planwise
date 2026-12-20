# Planwise NAS 0.5.8 Preview 安裝指南

適用於 fnOS x86-64、Docker Compose V2、局域網或 ZeroTier。**已經用過 NAS 版，請先看[保留舊資料更新](UPGRADE.md)**，不要重建管理員。

## 1. 準備完整目錄

1. 下載 [feature/planwise-v1 完整 ZIP](https://github.com/Z3ych1k/Planwise/archive/refs/heads/feature/planwise-v1.zip)，在 NAS 解壓。這是持續更新的開發分支，要重現同一版請記下所用的 Git 提交。
2. 找到同時有 [compose.yaml](../compose.yaml)、`.dockerignore`、`insights.py`、`planner.py`、`nas/Dockerfile` 和 `nas/static/` 的那一層。這就是下面指令的工作目錄。只上傳 YAML 會缺少建置檔。需要能下載基礎映像和 Python 套件。
3. 先確定 NAS 的內網 IP、要用的 TCP 埠及哪些裝置需要連線。範例採用 `192.168.1.100` 和 `9473`，請換成自己的值。Docker 容器內固定用 `8080`。

可在根目錄新增純文字 `.env`。例如只監聽指定的 NAS 內網 IP，填入以下三行。

```dotenv
PLANWISE_BIND_IP=192.168.1.100
PLANWISE_PORT=9473
PLANWISE_COOKIE_SECURE=0
```

留空採用預設的 `0.0.0.0:9473`，會監聽 NAS 的所有 IPv4 介面。請按需要用防火牆限制來源，只讓可信 LAN、ZeroTier 裝置存取。指定內網 IP 後，外出要經 ZeroTier 路由到這個 IP 才能連線。要直接使用 NAS 的 ZeroTier IP，可綁定該 IP 或讓兩個介面都監聽並限制來源。本設定使用 HTTP，不要做公網端口轉發。

## 2. 啟動服務，兩種方式選一種

**fnOS 圖形介面**　打開 Docker 的 Compose 專案管理，選本地專案目錄，指定剛才解壓的根目錄及根目錄的 `compose.yaml`。專案名建議 `planwise-nas`。保留 `planwise-data:/data`，選擇建置及啟動。若介面僅支援拉取映像或無法指定建置目錄，請用下列終端指令。

**NAS 主機終端／SSH**　在上述目錄執行。後面範例均使用根目錄 Compose。

```sh
docker compose version
docker compose config --quiet
docker compose up -d --build planwise
docker compose ps
docker compose logs --tail=60 planwise
```

瀏覽器打開 `http://192.168.1.100:9473/healthz`，確認 `ok` 為 `true`、`edition` 為 `nas`、`version` 為 `0.5.8`。登入網址是 `http://192.168.1.100:9473/`。如果改了埠，兩個網址都要更改。設定頁底部的 `v` 數字是個人資料版本，程式版本請看健康檢查。

## 3. 首次設定管理員

沒有預設密碼。只做下面其中一種，指令內的 `admin` 是自訂帳號名，`--admin` 才是授予管理員權限的選項。

**在 NAS 主機終端**，進入 Compose 目錄執行

```sh
docker compose exec planwise python -m nas.manage create-user admin --admin
```

**在 fnOS 容器終端**，進入 `planwise` 容器，使用互動式 TTY 和 `/bin/sh`，執行

```sh
python -m nas.manage create-user admin --admin
```

按 `New password` 和 `Repeat password` 提示輸入兩次同一個新密碼。輸入不會顯示星號。長度 12–200 字元，帳號為 3–40 個英文字母、數字、點、底線或連字號。看到 `Account updated. Other plans were not changed.` 後回到登入頁登入。密碼不用放入 YAML、APK 或 GitHub。

若帳號已存在，直接登入。忘記密碼時，可在 NAS 主機終端重設該帳號的密碼。這會撤銷該帳號的舊登入，行程保留。

```sh
docker compose exec planwise python -m nas.manage reset-password admin
```

## 4. 其他使用者與 Android

- 管理員在「事項與設定 → 邀請碼管理」產生邀請碼，當下複製給使用者。每碼限用一次，有效七天，可撤銷。
- 使用者在登入頁選「以邀請碼建立帳號」，填邀請碼、自訂帳號和密碼。每人獨立一張表。一般帳號沒有邀請碼管理。
- 在 Android 安裝 `Planwise-NAS-0.5.8-preview.apk`，輸入伺服器根網址，例如 `http://192.168.1.100:9473`，不加 `/healthz`、帳號或其他路徑。電腦和手機要用同一部 NAS、同一帳號。首次使用需要連線。
- 有舊本地 Android 資料時，先在本地版匯出 JSON，在 NAS 端核對帳號、先匯出原行程，再於「事項與設定」匯入。**匯入會取代該帳號的行程**。已有 NAS 資料的常規更新完全不需要這一步。

## 5. 驗收及保存

在電腦新增一件測試任務，手機同帳號重新整理，確認看到同一標題。首次啟用可用 `docker compose restart planwise` 重啟，再看帳號及任務是否仍在。資料位於容器 `/data/planwise.sqlite3`，透過持久卷留在 NAS。下一步請做一次[完整備份並核對掛載](UPGRADE.md)。

若看不到登入頁，先查 `docker compose ps`、日誌、綁定 IP、埠衝突和防火牆。HTTP 下若登入後返回登入頁，核對 `PLANWISE_COOKIE_SECURE=0`。自訂資料夾掛載需允許容器 UID/GID `10001:10001` 讀寫。不要將資料庫放在多台裝置共同開啟的 SMB 共用目錄。
