/**
 * 全域主題與場次導航索引 (workspace_index.js)
 * 供 dashboard.html 動態加載，相容本機 file:// 離線開啟
 */
window.__WORKSPACE_INDEX = {
  version: "1.0.0",
  last_updated: "2026-11-24T11:25:00+08:00",
  workspace_name: "Antigravity_Meetings",
  google_drive_status: {
    sync_ok: true,
    local_path: "Local: G:\\My Drive\\Antigravity_Meetings\\",
    conflicts_detected: 0
  },
  topics: [
    {
      topic_slug: "product-strategy",
      topic_name: "產品核心策略與架構研討",
      description: "跨場次產品策略、看板系統架構規劃與開發跟進會議",
      sessions: [
        {
          session_id: "2026-11-24_kickoff",
          title: "專案啟動暨即時看板定版會議",
          date: "2026-11-24",
          status: "active", // active | archived
          unresolved_count: 4,
          confirmed_count: 3,
          carried_over_count: 2,
          data_path: "topics/product-strategy/sessions/2026-11-24_kickoff/dashboard_data.js"
        }
      ]
    }
  ]
};
