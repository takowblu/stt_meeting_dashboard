/** 合成新手測試資料；分類為預置結果，不代表真實模型分析。 */
window.__SESSION_DATA = {
  "version": 1,
  "session_id": "2026-11-24_synthetic_kickoff",
  "topic_slug": "usability-test",
  "topic_name": "合成新手測試",
  "title": "試營運準備會議（合成資料）",
  "status": "active",
  "updated_at": "2026-11-24T09:10:00+08:00",
  "speakers": [
    { "id": "SPK_01", "name": "林怡君", "role": "PM／會議主持人", "locked": true },
    { "id": "SPK_02", "name": "陳柏宇", "role": "工程負責人", "locked": true },
    { "id": "SPK_03", "name": "周雅婷", "role": "法務代表", "locked": true }
  ],
  "pending_items": [
    {
      "id": "PEND-SYN-02",
      "title": "確認資料保留期限是否需要調整",
      "owner": "未定",
      "due": "未定",
      "issue_reasons": ["MISSING_OWNER", "VAGUE_DEADLINE", "CONDITIONAL_COMMITMENT"],
      "source_session": "2026-11-24_synthetic_kickoff",
      "is_carried_over": false,
      "prompt": "PM 確認：請指派負責人，並確認是否要調整資料保留期限及預計完成日期。",
      "clarified": false,
      "source_segment_id": "seg_001",
      "source_time": "09:04:30",
      "pm_confirmed": false
    }
  ],
  "confirmed_items": [
    {
      "id": "CONF-SYN-01",
      "title": "提交試營運檢查表",
      "owner": "陳柏宇",
      "due": "2026-12-03",
      "source_session": "2026-11-24_synthetic_kickoff",
      "source_segment_id": "seg_001",
      "source_time": "09:03:10",
      "confirmed_at": "2026-11-24T09:03:10+08:00",
      "confirmed_by": "AI（合成測試分類）"
    }
  ],
  "risk_prompts": [
    {
      "id": "RISK-SYN-01",
      "title": "試營運前的測試環境可能仍有間歇性逾時",
      "status": "AI 風險提示／待 PM 確認",
      "source_segment_id": "seg_001",
      "source_time": "09:06:12",
      "speaker": "陳柏宇"
    }
  ],
  "live_transcripts": [
    { "time": "09:03:10", "speaker": "陳柏宇", "speaker_id": "SPK_02", "text": "我會在十二月三日前提交試營運檢查表。" },
    { "time": "09:04:30", "speaker": "周雅婷", "speaker_id": "SPK_03", "text": "如果法務同意新條款，找個人下週再看一下資料保留期限。" },
    { "time": "09:06:12", "speaker": "陳柏宇", "speaker_id": "SPK_02", "text": "測試環境偶爾逾時，可能影響試營運準備。" }
  ],
  "key_summaries": [
    {
      "stage": "試營運準備",
      "time": "09:10",
      "bullets": ["一項有明確負責人與期限的承諾", "一項條件式待確認事項", "一項待 PM 確認的 AI 風險提示"]
    }
  ],
  "carried_over_references": []
};
