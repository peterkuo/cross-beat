# Cross Beat（過街高手）

極簡懷舊逐格過街反射小遊戲（極簡懷舊小遊戲系列 `#10`）。

## 特色
- 致敬經典 Frogger：雙向車流、河道漂浮木筏、後方推進線與 1.4 秒連跳最高 ×5 倍率
- 無盡與每日同種子模式，支援分享種子與目標分數連結
- GEO（極簡幾何）與 LCD（單色掌機）雙主題一鍵切換
- 支援方向鍵 / WASD / 滑動 / 4 向大按鈕、Web Audio 復古音效
- 支援 18 種語言、PWA 安裝、與單檔離線 `offline.html` 下載

## 本機開發與驗證
```bash
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/state-test.mjs
node tools/verify.mjs
```

## 授權
MIT License © 2026 TaiOne
