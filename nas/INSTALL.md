# fnOS 安裝教程與管理員密碼

適用 fnOS／x86-64／Docker Compose v2。預設埠 **9473**，網頁和 NAS APK 使用同一 NAS 地址。外出先連 ZeroTier，再使用可到達的 NAS IP。

**已有容器及資料：先看 [保留資料更新教程](UPGRADE.md)，不要新建另一個專案。** 已啟動新容器但從未建立帳號，直接看第三步「建立管理員」。

## 第一步：取得 Compose

將完整專案解壓至 NAS，保留 .dockerignore、nas/ 及根目錄 Python 檔案。0.3.1 開發版從目前目錄建置，避免誤用舊版遠端標籤。單檔安裝舊版仍可使用 [0.3.0 Release](https://github.com/Z3ych1k/Planwise/releases/tag/nas-v0.3.0-preview)。

第一次建置需要 NAS 能連 GitHub、Docker Hub 和 Python 套件來源。使用中的終端只需連到 NAS。

## 第二步：啟動服務

### A. fnOS Docker 圖形介面

選單名稱可能隨 fnOS 版本略有不同，操作對象是 Docker 的 Compose 專案及其容器。

1. 開啟 **Docker → Compose／專案 → 新增**。
2. 專案名稱可用 `planwise-nas`，選擇保存專案設定的資料夾。
3. 在解壓後的專案根目錄選取 compose.yaml。
4. 啟動／建置。首次需下載映像和套件；查看建置日誌，等待容器進入「執行中／健康」。
5. 瀏覽器開啟 `http://NAS的IP:9473/`。例如 NAS 為 `192.168.1.100`，就是 `http://192.168.1.100:9473/`。

能看到登入畫面代表服務已啟動，**不代表帳號已建立**。

### B. NAS 主機終端／SSH，完整專案部署

把完整專案放入 NAS 資料夾，`cd` 到該資料夾，使用有 Docker 權限的 NAS 終端執行：

```sh
docker compose up -d --build
docker compose ps
docker compose logs --tail 80 planwise
```

若沒有 Docker 權限，使用 NAS 管理員終端，或依原本管理方式在指令前加 `sudo`。

### C. 完整原始碼部署包

完整解壓，`cd` 到含 `nas/` 的專案根目錄：

```sh
docker compose -f nas/compose.yaml up -d --build
docker compose -f nas/compose.yaml ps
```

之後也要沿用相同的 `-f nas/compose.yaml`。以下預設以根目錄 Compose 為主。

## 第三步：建立管理員與自己設定的密碼

**沒有預設帳號／密碼。密碼不寫入 Compose、GitHub 或 APK，由你在終端自行設定。**

### 在 fnOS 圖形介面操作

1. 在容器清單找到本專案的 `planwise` 容器，進入 **終端／執行命令／Console**。
2. 開啟**互動／TTY 終端**；若需選 shell，填 `/bin/sh`。
3. 在**容器裡面**執行：

```sh
python -m nas.manage create-user admin --admin
```

4. 分別輸入你自己的新密碼，再按 Enter：

```text
New password (12+ characters):
Repeat password:
```

密碼長度 **12–200 字元**，兩次需相同。輸入時**不顯示字元或星號**是正常的；不用把密碼寫入指令，也不要把上面提示文字當成密碼。

5. 顯示 `Account updated. Other plans were not changed.` 即成功。
6. 回網頁，以帳號 **`admin`** 和你剛才設定的密碼登入。

`admin` 是上述指令選用的帳號名，可換成自己的名稱（3–40 個英文字母、數字、點、底線或連字號）。它與 fnOS、ZeroTier、GitHub 的帳號和密碼獨立。

### 在 NAS 主機終端操作

尚未進入容器的 NAS SSH／終端，執行：

```sh
docker compose exec planwise python -m nas.manage create-user admin --admin
```

方法 C 則執行：

```sh
docker compose -f nas/compose.yaml exec planwise python -m nas.manage create-user admin --admin
```

不在 Compose 資料夾，可先 `docker ps` 查看容器名稱，再用：

```sh
docker exec -it 你的容器名稱 python -m nas.manage create-user admin --admin
```

替換實際容器名稱。以上為替代做法，只做適合你的一種。**容器內直接執行 Python；NAS 主機才執行 Docker 指令。**

### 已建立帳號／忘記密碼

`Username already exists.` 表示帳號已有，重複建立不會覆寫它。忘記密碼時，在容器互動終端執行：

```sh
python -m nas.manage reset-password admin
```

NAS 主機終端則是：

```sh
docker compose exec planwise python -m nas.manage reset-password admin
```

再輸入兩次新密碼。重設會登出該帳號所有裝置，**保留行程**。已登入也可在第三頁「帳號與安全」改密碼。

## 第四步：組員、手機及舊資料

- 管理員登入後，第三頁「邀請碼管理」按「產生邀請碼」，複製當次顯示的完整代碼給新使用者。每碼只可用一次、產生後 7 天有效，未使用的可撤銷；離開後無法重新查回原碼，遺失時撤銷並產生新碼。
- 新使用者開登入頁，按「以邀請碼建立帳號」，輸入邀請碼、自選帳號、密碼及確認密碼，成功後自動登入自己的空白表。帳號為 3–40 個英文字母、數字、點、底線或連字號；密碼 12–200 字元。
- 邀請碼只會建立一般帳號；第三頁保留個人時間、語言、匯入匯出與更改自己的密碼，沒有邀請碼管理。管理員不會在網頁看到他人行程。
- 電腦／手機瀏覽器用相同 NAS 地址、相同帳號，即使用同一張表。
- **NAS APK** 首次輸入 `http://NAS的IP:9473` 後登入；外出先連 ZeroTier，可使用 NAS 的 ZeroTier IP。第三頁底部可改 NAS 地址。
- **本地 Android APK** 是另一個應用，不需要 NAS，與 NAS 表不自動同步。
- 舊版本第三頁匯出 JSON，再到 NAS 版第三頁匯入。只取代當前帳號，伺服器保留匯入前備份。
- NAS APK 立即顯示內置介面與快取，背景 API 最多等待 8 秒。離線僅查看；沒有快取的首次使用者會看到登入／重連畫面，需要連線才能取得資料。

## 第五步：端口、升級與備份

`9473:8080` 左邊 **9473** 是 NAS 對外埠，右邊 **8080** 是容器內埠。若 9473 被占用，可改左邊，網頁／APK 地址也要改。

舊部署若仍用 8088，可以繼續沿用舊映射；以你 Compose 左邊實際的埠為準。

資料在 named volume 對應的 `/data`。**升級沿用原專案名稱和資料卷**；另一個專案可能得到空白卷，看似帳號消失。請勿執行 `docker compose down -v` 或刪除資料卷。

日常第三頁匯出個人 JSON。完整資料庫備份（換成當天日期，不能覆寫同名檔）：

```sh
docker compose exec planwise python -m nas.manage backup-db /data/backup-2026-11-12.sqlite3
docker compose cp planwise:/data/backup-2026-11-12.sqlite3 ./backup-2026-11-12.sqlite3
```

完整專案部署更新 Compose 版本後，在原專案重新建置：

```sh
docker compose up -d --build
```

方法 C 先更新完整原始碼，再 `docker compose -f nas/compose.yaml up -d --build`。從 GUI 改用終端、或兩份 Compose 互換前，先核對現有容器的專案名稱與掛載資料卷。

完整步驟、資料卷核對、備份檔複製、驗證版本及 APK 升級說明，見 [0.2.0 → 0.3.0 更新教程](UPGRADE.md)。GitHub 發布不會自動更新已執行的容器。

## 常見問題

| 情況 | 處理 |
| --- | --- |
| 從未設密碼，無法登入 | 第三步建立管理員，沒有預設密碼 |
| 密碼輸入沒反應 | 不顯示字元是正常的；確認互動／TTY 模式，輸入後 Enter |
| 容器內 `docker: not found` | 已在容器內，直接執行 `python -m nas.manage ...` |
| 找不到 Compose | 主機終端 `cd` 到檔案資料夾，或指定正確 `-f` |
| 網頁打不開 | 查容器健康、NAS IP、映射埠、局域網／ZeroTier 連線 |
| 建置卡在下載 | 查 NAS 到 GitHub／Docker Hub／Python 套件來源的連線；完整原始碼部署可減少建置對 GitHub 的依賴 |
| 升級後空白 | 查專案名稱、資料卷和登入帳號，先保留舊卷 |

本教程未宣稱已在你的 fnOS GUI 和 ZeroTier 網路實機安裝。參考：[Compose 互動終端](https://docs.docker.com/reference/cli/docker/compose/exec/)、[專案名稱與隔離](https://docs.docker.com/compose/how-tos/project-name/)。
