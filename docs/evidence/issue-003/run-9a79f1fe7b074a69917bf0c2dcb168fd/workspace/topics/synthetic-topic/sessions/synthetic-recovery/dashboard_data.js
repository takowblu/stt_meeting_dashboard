/** 自動發布 (v1) */
window.__SESSION_DATA = {
  "version": 1,
  "pm_state_revision": 3,
  "session_id": "synthetic-recovery",
  "topic_slug": "synthetic-topic",
  "title": "ISSUE-003 synthetic-recovery",
  "status": "active",
  "updated_at": "2026-11-24T16:15:30.6561430+08:00",
  "speakers": [
    {
      "id": "SPK_01",
      "name": "不可自動套用的目錄姓名",
      "role": "參與者",
      "locked": false
    }
  ],
  "pending_items": [
    {
      "due": "未定",
      "source_speaker_id": "SPK_01",
      "source_segment_id": "seg_001",
      "source_quote": "這個期限還沒確認，先列為待辦請 PM 補齊。",
      "source_transcript_id": "transcript-001",
      "status": "pending",
      "source_time": "00:00:01",
      "id": "AI-seg_001-PEND_01",
      "issue_reasons": [
        "MISSING_OWNER",
        "VAGUE_DEADLINE"
      ],
      "owner": "未定",
      "title": "補齊待辦期限",
      "prompt": "PM 確認：請補齊這項待辦的負責人與期限。",
      "analysis_source": "mock_agent_fixture"
    },
    {
      "id": "PM-PENDING-01",
      "title": "既有 PM 待確認事項"
    }
  ],
  "confirmed_items": [
    {
      "id": "PM-CONFIRMED-01",
      "title": "既有 PM 確認事項"
    }
  ],
  "live_transcripts": [
    {
      "id": "transcript-001",
      "time": "00:00:01",
      "start_ms": 1000,
      "end_ms": 2400,
      "speaker_id": "SPK_01",
      "speaker": "SPK_01",
      "text": "這個期限還沒確認，先列為待辦請 PM 補齊。",
      "tags": [
        "mock",
        "synthetic"
      ]
    }
  ],
  "key_summaries": [
    {
      "stage": "會議即時推進摘要",
      "time": "16:15",
      "bullets": [
        "目前累計已完成 1 個錄音分段分析",
        "待確認追蹤事項: 2 項",
        "已拍板確認事項: 1 項"
      ]
    }
  ],
  "carried_over_references": []
};
