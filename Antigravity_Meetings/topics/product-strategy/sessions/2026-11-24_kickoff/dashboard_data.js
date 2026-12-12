/** 自動發布 (v5) */
window.__SESSION_DATA = {
    "pending_items":  [
                          {
                              "id":  "PEND-01",
                              "title":  "完成 AI 協作工具評測並選定主模型端點",
                              "owner":  "未定",
                              "due":  "未定",
                              "issue_reasons":  [
                                                    "MISSING_OWNER",
                                                    "VAGUE_DEADLINE"
                                                ],
                              "source_session":  "2026-11-20_pre_kickoff",
                              "is_carried_over":  true,
                              "prompt":  "PM 確認：［尚未指派負責人與明確截止日］請確認由誰負責完成 AI 協作工具評測，並訂定具體驗收日期？",
                              "clarified":  false,
                              "source_segment_id":  "seg_001",
                              "source_time":  "09:02:15",
                              "pm_confirmed":  false
                          },
                          {
                              "id":  "PEND-02",
                              "title":  "提交行銷活動與預算分配明細",
                              "owner":  "Sarah",
                              "due":  "未定",
                              "issue_reasons":  [
                                                    "VAGUE_DEADLINE"
                                                ],
                              "source_session":  "2026-11-20_pre_kickoff",
                              "is_carried_over":  true,
                              "prompt":  "PM 確認：［缺截止日］Sarah 請確認行銷活動預算預計哪一天前提交完整報表？",
                              "clarified":  false,
                              "source_segment_id":  "seg_001",
                              "source_time":  "09:03:40",
                              "pm_confirmed":  false
                          },
                          {
                              "id":  "PEND-03",
                              "title":  "調整 API 串接規格與中場休息輪詢機制",
                              "owner":  "Jason",
                              "due":  "2026-11-26",
                              "issue_reasons":  [
                                                    "AMBIGUOUS_SCOPE"
                                                ],
                              "source_session":  "2026-11-24_kickoff",
                              "is_carried_over":  false,
                              "prompt":  "PM 確認：［語意模糊］Jason 提及『中場休息前後重新連線處理』，具體重試次數與超時秒數上限請補充規格。",
                              "clarified":  false,
                              "source_segment_id":  "seg_001",
                              "source_time":  "09:04:10",
                              "pm_confirmed":  false
                          },
                          {
                              "id":  "PEND-04",
                              "title":  "離線 file:// 載入下 LocalStorage 與 PM 修補檔雙軌回寫備援",
                              "owner":  "未定",
                              "due":  "未定",
                              "issue_reasons":  [
                                                    "MISSING_OWNER",
                                                    "AMBIGUOUS_SCOPE"
                                                ],
                              "source_session":  "2026-11-24_kickoff",
                              "is_carried_over":  false,
                              "prompt":  "PM 確認：［缺負責人/範疇未定］請指派工程師確認瀏覽器 File System Access API 權限被拒時之自動彈窗下載流程。",
                              "clarified":  false,
                              "source_segment_id":  "seg_001",
                              "source_time":  "09:05:00",
                              "pm_confirmed":  false
                          }
                      ],
    "speakers":  [
                     {
                         "id":  "SPK_01",
                         "name":  "林奕辰",
                         "role":  "PM / 產品負責人",
                         "locked":  true,
                         "voice_profile_ref":  "profile_spk_01.dat",
                         "notes":  "主持會議與拍板決策"
                     },
                     {
                         "id":  "SPK_02",
                         "name":  "周子晴",
                         "role":  "系統架構師 / Tech Lead",
                         "locked":  true,
                         "voice_profile_ref":  "profile_spk_02.dat",
                         "notes":  "負責整體技術架構與資料流"
                     },
                     {
                         "id":  "SPK_03",
                         "name":  "陳柏翰",
                         "role":  "資深前端工程師",
                         "locked":  false,
                         "voice_profile_ref":  "profile_spk_03.dat",
                         "notes":  "負責看板動態刷新與互動工作台"
                     },
                     {
                         "id":  "SPK_04",
                         "name":  "張雅筑",
                         "role":  "後端與 AI 模型工程師",
                         "locked":  false,
                         "voice_profile_ref":  "profile_spk_04.dat",
                         "notes":  "負責 STT 轉錄管線與語意分析"
                     }
                 ],
    "live_transcripts":  [
                             {
                                 "time":  "11:50:47",
                                 "tags":  [
                                              "已分析"
                                          ],
                                 "speaker":  "林奕辰",
                                 "text":  "會議錄音分段 [seg_002] 已由 Agent 自動轉錄並完成聲紋特徵對齊。"
                             }
                         ],
    "updated_at":  "2026-11-24T11:50:47.9091340+08:00",
    "version":  5,
    "confirmed_items":  [
                            {
                                "id":  "CONF-01",
                                "title":  "全系統收斂於單一 Antigravity 工作區並採用本機掛載 Google Drive",
                                "owner":  "周子晴",
                                "due":  "2026-11-24",
                                "issue_reasons":  [

                                                  ],
                                "source_session":  "2026-11-24_kickoff",
                                "is_carried_over":  false,
                                "confirmed_at":  "2026-11-24T09:03:10+08:00",
                                "confirmed_by":  "林奕辰",
                                "source_segment_id":  "seg_001",
                                "source_time":  "09:02:50"
                            },
                            {
                                "id":  "CONF-02",
                                "title":  "看板刷新嚴禁整頁 reload()，採動態 script 局部 DOM 更新機制",
                                "owner":  "陳柏翰",
                                "due":  "2026-11-25",
                                "issue_reasons":  [

                                                  ],
                                "source_session":  "2026-11-24_kickoff",
                                "is_carried_over":  false,
                                "confirmed_at":  "2026-11-24T09:04:20+08:00",
                                "confirmed_by":  "林奕辰",
                                "source_segment_id":  "seg_001",
                                "source_time":  "09:03:30"
                            },
                            {
                                "id":  "CONF-03",
                                "title":  "角色庫跨多場次共用但按主題隔離，防止不同專案串音",
                                "owner":  "張雅筑",
                                "due":  "2026-11-26",
                                "issue_reasons":  [

                                                  ],
                                "source_session":  "2026-11-24_kickoff",
                                "is_carried_over":  false,
                                "confirmed_at":  "2026-11-24T09:05:00+08:00",
                                "confirmed_by":  "林奕辰",
                                "source_segment_id":  "seg_001",
                                "source_time":  "09:04:45"
                            }
                        ],
    "session_id":  "2026-11-24_kickoff",
    "status":  "active",
    "carried_over_references":  [

                                ],
    "title":  "專案啟動暨即時看板定版會議",
    "key_summaries":  [
                          {
                              "time":  "11:50",
                              "bullets":  [
                                              "目前累計已完成 2 個錄音分段分析",
                                              "待確認追蹤事項: 4 項",
                                              "已拍板確認事項: 3 項"
                                          ],
                              "stage":  "會議即時推進摘要"
                          }
                      ],
    "topic_slug":  "product-strategy"
};
