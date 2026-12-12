# 合成新手測試工作區

`seed/Antigravity_Meetings/` 是版本控制中的合成測試 seed；受測 subagent 不操作 seed。每個 subagent 使用獨立執行副本，避免兩個角色互相污染狀態。

建立 PM 測試副本與乾淨 Chrome profile：

```powershell
.\test_workspace\New-TestRun.ps1 -RunId pm-01
.\test_workspace\Open-TestRun.ps1 -RunId pm-01
```

建立高階經理測試副本時使用不同 ID，例如 `executive-01`，並分別執行兩個腳本。`Open-TestRun.ps1` 以每次測試專用的 Chrome profile 直接開啟本機看板，避免沿用既有 IndexedDB 目錄授權。若測試需要本機寫入，只授權 `New-TestRun.ps1` 輸出的執行副本根目錄。

每次測試使用新的 RunId；腳本不會覆寫既有副本或 profile。測試完成後保留原始觀察紀錄，執行副本與 profile 可在確認不再需要後單獨移除。不要把測試操作後的資料當成正式紀錄提交。

此 seed 只含合成逐字稿和預置分類，沒有真實音訊，也不代表實際模型輸出。Chrome 的 `file://` 目錄授權與錄音支援仍須實際驗證。
