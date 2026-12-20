# 已有 NAS 的保留資料更新指南

適用於 fnOS x86-64 的 Planwise NAS 0.2.x／0.3.x 升級至 0.5.8 Preview，以及日後用同一份資料更新程式。新用戶請看[首次安裝](INSTALL.md)。

**順序是先備份，再更新 Docker，核對舊資料後才更新 NAS APK。** GitHub 更新後，NAS 不會自動部署。整個過程不用刪除專案、不用重新建帳號、不用匯入 JSON。請先暫停所有裝置的編輯，直到驗收完成。

## 1. 找回原專案及資料

在 fnOS 的 Docker 專案、容器和掛載頁查看原設定。記下專案名、服務名、埠、綁定 IP、容器的 `/data` 來源，以及舊 Compose、`.env` 和任何額外設定。把舊專案目錄保留。下列指令均在 **NAS 主機終端** 執行，請在同一個 shell 完成，先切到舊專案目錄。

```sh
docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Ports}}'
OLD=planwise-nas-planwise-1   # 換成上一行顯示的實際容器名稱
PROJECT=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$OLD")
echo "$PROJECT"
docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Type}} {{.Name}} {{.Source}}{{end}}{{end}}' "$OLD"
docker exec "$OLD" sh -c 'echo "$PLANWISE_DATABASE"; test -s /data/planwise.sqlite3'
```

- `volume` 類型記下實際 **Name**，例如 `planwise-nas_planwise-data`。`bind` 類型則記下 **Source 絕對路徑**。新目錄使用相同的相對路徑可能指向不同資料。
- 專案名空白、沒有 `/data`、資料庫路徑曾自訂或最後一條失敗時，先確認原本用哪一份資料庫。以下範例假設標準服務名 `planwise` 及 `/data/planwise.sqlite3`。
- 不要執行 `docker compose down -v`、清理資料卷、刪除舊專案資料，或讓兩套 Planwise 同時對原資料庫寫入。

## 2. 備份到容器外，先驗證再升級

在同一個主機終端執行。若 NAS 家目錄空間有限，請將 `SAFE` 設到另一個有權限的 NAS 備份目錄。

```sh
umask 077
STAMP=$(date +%Y%m%d-%H%M%S)
SAFE="$HOME/planwise-backups/$STAMP"
mkdir -p "$SAFE"
DB="before-$STAMP.sqlite3"
IMAGE=$(docker inspect -f '{{.Image}}' "$OLD")
docker image tag "$IMAGE" "planwise-nas:rollback-$STAMP"
docker exec "$OLD" python -m nas.manage backup-db "/data/$DB" &&
docker cp "$OLD:/data/$DB" "$SAFE/$DB" &&
chmod 600 "$SAFE/$DB" &&
docker run --rm --network none --read-only --user 0:0 -v "$SAFE:/backup:ro" "$IMAGE" \
  python -c 'import sqlite3,sys; c=sqlite3.connect("file:/backup/"+sys.argv[1]+"?mode=ro&immutable=1",uri=True); assert c.execute("PRAGMA integrity_check").fetchall()==[("ok",)]; print("OK, accounts:",c.execute("SELECT count(*) FROM users").fetchone()[0])' "$DB"
echo "$SAFE/$DB"
```

**確認印出 OK 和預期帳號數目才繼續。** 若 `docker cp` 的檔案權限不足，使用有 Docker 權限的 NAS 管理員終端操作。請把驗證過的檔案另存至受保護的異機備份位置，記下時間戳及回退映像名稱。不要只複製正在使用的主資料庫檔案，尚在 WAL 的變更可能遺失。

| 資料 | 位置和用途 |
| --- | --- |
| 全站 SQLite | `/data/planwise.sqlite3`，包含帳號、密碼雜湊、登入狀態、邀請碼記錄、每人任務、課程、私人時間、設定及投入紀錄。完整備份可還原整站，須限制存取。 |
| 個人 JSON | 「事項與設定」匯出，只用於單一帳號的移轉或復原。匯入會覆蓋該帳號的行程。 |
| 唯讀 HTML／裝置快取 | 供離線查看。無法還原帳號或更新 NAS。登出後自行保管已下載的檔案。 |
| Compose、`.env`、舊映像 | 另行保存，用於還原服務配置。不要將私密設定或備份提交 Git。 |

## 3. 建置新版，指定舊掛載

下載[開發分支完整 ZIP](https://github.com/Z3ych1k/Planwise/archive/refs/heads/feature/planwise-v1.zip)，解壓到獨立目錄，切換到含根目錄 `compose.yaml`、`.dockerignore` 和 `nas/` 的那層。沿用原本的埠、IP 和環境設定。下列兩種掛載方式只選一種。

**原先使用 Docker volume**。保留服務內的 `- planwise-data:/data`，把檔案最底部的頂層 `volumes` 改成如下內容。請把名稱換成第 1 步的實際 Name。加上 `external: true` 後名稱錯誤會停止啟動，避免誤建空卷。

```yaml
volumes:
  planwise-data:
    external: true
    name: planwise-nas_planwise-data
```

**原先使用 bind mount**。把 `services.planwise.volumes` 改成下列片段，換成原本的絕對路徑。確認該目錄內已有原資料庫且 UID/GID 10001 可讀寫。可移除不用的頂層 `volumes` 宣告。

```yaml
    volumes:
      - type: bind
        source: /vol1/docker/planwise/data
        target: /data
        bind:
          create_host_path: false
```

**主機終端更新**。先檢查輸出的專案名、埠、掛載、建置目錄及資料庫路徑。確認正確才執行第二組。

```sh
docker compose -p "$PROJECT" config
docker compose -p "$PROJECT" build planwise
```

```sh
docker compose -p "$PROJECT" up -d --no-build --pull never planwise
docker compose -p "$PROJECT" ps
docker compose -p "$PROJECT" logs --tail=60 planwise
NEW=$(docker compose -p "$PROJECT" ps -q planwise)
docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Type}} {{.Name}} {{.Source}}{{end}}{{end}}' "$NEW"
```

**fnOS 圖形介面更新**。完成備份後，可改為編輯原 Compose 專案，保留原名、埠及已核對的掛載，指定新版完整原始碼目錄，重新建置並更新服務。若介面無法切換目錄或執行建置，使用上面的主機終端方法。單按重啟仍會使用舊映像。

## 4. 驗收與手機更新

1. 對照第 1 步，確認 `/data` 的來源完全相同。開啟 `http://NAS的IP:原埠/healthz`，本版應為 `0.5.8`。
2. 在電腦強制重新整理，使用原帳號確認舊任務、課程、私人時間、投入紀錄、拆分及手動位置。若看到空表，**先停止新版並核對掛載及登入帳號**。不要建立新管理員或匯入空的備份。
3. 手機用新版 `Planwise-NAS-0.5.8-preview.apk` 覆蓋安裝舊 NAS 版。APK 內置介面支援離線開啟，必須另外升級。保持相同的 NAS 網址，再核對同一帳號。若 Android 報簽章衝突，先保留舊 App，查清安裝來源。本地 Android 版是另一個 App。
4. 先在其中一端建立測試任務，另一端重新整理後確認，再恢復正常使用。把新版目錄、專案名和掛載記錄留作下次更新。

## 5. 出問題如何回退

如果只是掛載錯，先停新服務，修正到原來的卷或目錄再啟動。以下是需要回到升級前資料時的做法。恢復備份會回到備份當刻，後來的變更要另外保留。先將目前資料庫另做備份，保留原卷。

```sh
docker compose -p "$PROJECT" stop planwise
RESTORE="planwise-restore-$(date +%Y%m%d-%H%M%S)"
docker volume create "$RESTORE"
docker run --rm --network none --user 0:0 -v "$SAFE:/backup:ro" -v "$RESTORE:/data" \
  "planwise-nas:rollback-$STAMP" sh -ec 'test ! -e /data/planwise.sqlite3; cp "/backup/$1" /data/planwise.sqlite3; chown 10001:10001 /data /data/planwise.sqlite3' sh "$DB"
echo "$RESTORE"
```

在舊專案的 Compose **副本**內，將 `image` 指向前面記下的 `planwise-nas:rollback-時間戳`，移除 `build` 和 `pull_policy: build`。依第 3 步 volume 範例掛上新還原卷，`name` 改成剛印出的實際值。確認沒有再掛舊目錄。在該副本目錄執行 `docker compose -p "$PROJECT" config`，核對後用 `docker compose -p "$PROJECT" up -d --no-build --pull never planwise` 啟動，重新驗收。這樣可避免混用舊的 WAL、SHM 旁檔，原卷仍可供排查。
