"use strict";

const assert = require("node:assert/strict");
const { webcrypto } = require("node:crypto");
const { initializeSessionState, rollbackSessionInitialization, importAgentResult, recoverPendingCommit, publishPendingCommit } = require("../Antigravity_Meetings/browser_agent_result_pipeline.js");
const { validateAgentResult } = require("../Antigravity_Meetings/agent_result_validation.js");

globalThis.AgentResultValidation = { validateAgentResult };

class MemoryFile {
  constructor(name, content) { this.name = name; this.content = content; this.kind = "file"; this.failNextClose = false; }
  async getFile() {
    const bytes = Buffer.from(this.content);
    return {
      name: this.name,
      size: bytes.length,
      text: async () => this.content,
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
    };
  }
  async createWritable() {
    let next = "";
    return {
      write: async value => { next = typeof value === "string" ? value : await value.text(); },
      close: async () => {
        if (this.failNextClose) {
          this.failNextClose = false;
          throw new Error(`synthetic interrupted write: ${this.name}`);
        }
        this.content = next;
      },
      abort: async () => {}
    };
  }
}

class MemoryDirectory {
  constructor(name) { this.name = name; this.kind = "directory"; this.directories = new Map(); this.files = new Map(); }
  async getDirectoryHandle(name, options = {}) {
    let value = this.directories.get(name);
    if (!value && options.create) { value = new MemoryDirectory(name); this.directories.set(name, value); }
    if (!value) throw Object.assign(new Error(`Missing directory ${name}`), { name: "NotFoundError" });
    return value;
  }
  async getFileHandle(name, options = {}) {
    let value = this.files.get(name);
    if (!value && options.create) { value = new MemoryFile(name, ""); this.files.set(name, value); }
    if (!value) throw Object.assign(new Error(`Missing file ${name}`), { name: "NotFoundError" });
    return value;
  }
  async removeEntry(name) {
    if (this.files.delete(name) || this.directories.delete(name)) return;
    throw Object.assign(new Error(`Missing entry ${name}`), { name: "NotFoundError" });
  }
  async *entries() {
    for (const [name, value] of this.directories) yield [name, value];
    for (const [name, value] of this.files) yield [name, value];
  }
}

function json(value) { return JSON.stringify(value, null, 2) + "\n"; }
async function putFile(directory, name, value) {
  directory.files.set(name, new MemoryFile(name, typeof value === "string" ? value : json(value)));
}
async function buildWorkspace() {
  const root = new MemoryDirectory("Antigravity_Meetings");
  const topics = await root.getDirectoryHandle("topics", { create: true });
  const topic = await topics.getDirectoryHandle("synthetic-topic", { create: true });
  const sessions = await topic.getDirectoryHandle("sessions", { create: true });
  const session = await sessions.getDirectoryHandle("session_synthetic", { create: true });
  const audio = await session.getDirectoryHandle("audio", { create: true });
  const inbox = await audio.getDirectoryHandle("inbox", { create: true });
  await audio.getDirectoryHandle("processed", { create: true });
  await session.getDirectoryHandle("transcript_handoff", { create: true });
  await session.getDirectoryHandle("segments", { create: true });
  const audioBytes = "synthetic audio bytes";
  await putFile(inbox, "seg_synthetic.webm", audioBytes);
  const audioFile = await (await inbox.getFileHandle("seg_synthetic.webm")).getFile();
  const digest = await webcrypto.subtle.digest("SHA-256", await audioFile.arrayBuffer());
  const audioHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  const sourceAudio = {
    schema_version: 1, segment_id: "seg_synthetic", file_name: "seg_synthetic.webm",
    source_file_name: "synthetic.m4a", source_sha256: "b".repeat(64),
    source_start_ms: 0, source_end_ms: 10000, source_duration_ms: 10000
  };
  await putFile(inbox, "seg_synthetic.webm.source.json", sourceAudio);
  const handoff = {
    schema_version: 1, adapter: "local-stt-transcript", segment_id: "seg_synthetic", audio_sha256: audioHash,
    transcript_id: "seg_synthetic-r1", transcript_revision: 1, source_audio: sourceAudio,
    instruction: "Analyze transcript text only. Do not request or transmit audio bytes.",
    transcript_text: [{ transcript_id: "t001", start_ms: 1000, end_ms: 2000, speaker_id: "speaker_01", text: "Synthetic citation text." }],
    case_task_context: { schema_version: 1, status: "ready", topic_slug: "synthetic-topic", case_state_revision: 1, open_tasks: [] }
  };
  const handoffs = await session.getDirectoryHandle("transcript_handoff");
  await putFile(handoffs, "seg_synthetic.r1.json", handoff);
  const state = {
    schema_version: 2, topic_slug: "synthetic-topic", session_id: "session_synthetic",
    title: "Synthetic session", version: 1, processed_files: [], pending_items: []
  };
  await putFile(session, "session_state.json", state);
  await putFile(session, "pm_state.json", {
    schema_version: 1, revision: 0, topic_slug: "synthetic-topic", session_id: "session_synthetic",
    status: "active", pending_items: [], confirmed_items: [], speakers: [], locked_speakers: {}
  });
  const result = {
    schema_version: 1, adapter: "agent-session-result", segment_id: "seg_synthetic", audio_sha256: audioHash,
    transcript_id: handoff.transcript_id, transcript_revision: 1, source_audio: sourceAudio,
    transcripts: [{ id: "t001", time: "00:00:01", start_ms: 1000, end_ms: 2000, speaker_id: "speaker_01", speaker: "speaker_01", text: "Synthetic citation text." }],
    stage_summary: { stage: "Synthetic stage", bullets: ["Synthetic summary"] },
    case_progress: { summary: "Synthetic case progress.", bullets: ["Synthetic progress"] },
    extracted_actions: [{ type: "PENDING", id_hint: "PEND_SYNTHETIC", title: "Synthetic action", prompt: "Synthetic prompt", source_transcript_id: "t001", source_time: "00:00:01", source_speaker_id: "speaker_01", source_quote: "citation text" }],
    case_task_closure_candidates: []
  };
  return { root, session, inbox, audio, result, state, audioHash };
}

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

async function verifyWorkerStateInitialization() {
  const fixture = await buildWorkspace();
  fixture.session.files.delete("session_state.json");
  const options = {
    rootHandle: fixture.root,
    topicSlug: "synthetic-topic",
    sessionId: "session_synthetic",
    title: "Synthetic initialized session",
    createdAt: "2026-12-14T00:00:00.000Z"
  };
  const created = await initializeSessionState(options);
  assert.equal(created.created, true, "pipeline owns the first Worker-state write");
  assert.deepEqual(created.state, {
    schema_version: 2,
    session_id: "session_synthetic",
    topic_slug: "synthetic-topic",
    title: "Synthetic initialized session",
    created_at: "2026-12-14T00:00:00.000Z",
    version: 1,
    processed_files: []
  });
  const stateHandle = await fixture.session.getFileHandle("session_state.json");
  const afterCreate = await (await stateHandle.getFile()).text();
  const repeated = await initializeSessionState({ ...options, title: "Replacement must not write" });
  assert.equal(repeated.created, false, "retry detects an existing Worker state");
  assert.equal(await (await stateHandle.getFile()).text(), afterCreate, "retry never overwrites an existing Worker state");

  const writeFailureFixture = await buildWorkspace();
  writeFailureFixture.session.files.delete("session_state.json");
  const originalGetFileHandle = writeFailureFixture.session.getFileHandle.bind(writeFailureFixture.session);
  writeFailureFixture.session.getFileHandle = async (name, fileOptions = {}) => {
    const handle = await originalGetFileHandle(name, fileOptions);
    if (name === "session_state.json" && fileOptions.create) handle.failNextClose = true;
    return handle;
  };
  await assert.rejects(() => initializeSessionState({ ...options, rootHandle: writeFailureFixture.root }), /synthetic interrupted write/);
  assert.equal(writeFailureFixture.session.files.has("session_state.json"), false,
    "a failed initial write removes its own empty file so a safe retry remains possible");

  const mismatched = { ...created.state, session_id: "different_session" };
  stateHandle.content = json(mismatched);
  const mismatchBefore = await (await stateHandle.getFile()).text();
  await assert.rejects(() => initializeSessionState(options), /topic_slug\/session_id/);
  assert.equal(await (await stateHandle.getFile()).text(), mismatchBefore, "identity mismatch is rejected without modifying the source state");
  stateHandle.content = json(created.state);
  assert.deepEqual(await rollbackSessionInitialization({
    rootHandle: fixture.root,
    topicSlug: "synthetic-topic",
    sessionId: "session_synthetic",
    expectedState: created.state
  }), { removed: true }, "failed later bootstrap writes can roll back the unchanged initial Worker state");
  assert.equal(fixture.session.files.has("session_state.json"), false, "successful rollback removes only the initial Worker state");

  const changedState = { ...created.state, version: 2 };
  await putFile(fixture.session, "session_state.json", changedState);
  assert.deepEqual(await rollbackSessionInitialization({
    rootHandle: fixture.root,
    topicSlug: "synthetic-topic",
    sessionId: "session_synthetic",
    expectedState: created.state
  }), { removed: false, reason: "changed" }, "rollback preserves a Worker state changed after initialization");
  assert.equal(await (await fixture.session.getFileHandle("session_state.json")).getFile().then(file => file.text()), json(changedState));
  console.log("Browser Agent result pipeline: fresh Worker state initializes once, retries and identity mismatch preserve it, and failed bootstrap rollback removes only the unchanged initial state.");
}

async function verifySessionLockContention() {
  const held = new Set();
  let acquiredCount = 0;
  globalThis.navigator.locks = {
    async request(name, options, callback) {
      if (held.has(name)) {
        assert.equal(options.ifAvailable, true, "same-session imports must fail promptly instead of waiting behind a tab");
        return callback(null);
      }
      held.add(name);
      acquiredCount += 1;
      try { return await callback({ name }); }
      finally { held.delete(name); }
    }
  };

  const fixture = await buildWorkspace();
  const sessionData = { topic_slug: "synthetic-topic", session_id: "session_synthetic" };
  const resultText = JSON.stringify(fixture.result);
  const resultFile = { name: "seg_synthetic.r1.json", text: async () => resultText };
  const stateHandle = await fixture.session.getFileHandle("session_state.json");
  const stateBefore = await (await stateHandle.getFile()).text();
  const enteredCommitCallback = deferred();
  const releaseFirstImport = deferred();
  const firstImport = importAgentResult({
    rootHandle: fixture.root, topicSlug: sessionData.topic_slug, sessionId: sessionData.session_id, resultFile, sessionData,
    onPendingCommit: async () => {
      enteredCommitCallback.resolve();
      await releaseFirstImport.promise;
    }
  });
  await enteredCommitCallback.promise;
  assert.equal(held.has("meeting-session:synthetic-topic/session_synthetic"), true, "the first importer holds its per-session lock through the commit boundary");

  let competingCallbackCalled = false;
  await assert.rejects(() => importAgentResult({
    rootHandle: fixture.root, topicSlug: sessionData.topic_slug, sessionId: sessionData.session_id, resultFile, sessionData,
    onPendingCommit: async () => { competingCallbackCalled = true; }
  }), /正由另一個分頁處理/);
  assert.equal(competingCallbackCalled, false, "a blocked second tab cannot reach journal creation");
  assert.equal(await (await stateHandle.getFile()).text(), stateBefore, "lock contention leaves Worker state untouched");
  assert.equal(fixture.session.files.has(".browser_agent_result_commit.json"), false, "lock contention creates no commit journal");
  assert.equal(fixture.session.directories.get("segments").files.size, 0, "lock contention creates no analysis snapshot");
  assert.equal(fixture.inbox.files.has("seg_synthetic.webm"), true, "lock contention leaves source audio in the inbox");
  assert.equal(await resultFile.text(), resultText, "lock contention leaves the selected Agent JSON unchanged");

  releaseFirstImport.resolve();
  const committed = await firstImport;
  assert.equal(held.size, 0, "the first importer releases its lock after committing");
  assert.equal(committed.workerState.version, 2);
  let projectionPublished = false;
  await publishPendingCommit({
    rootHandle: fixture.root, topicSlug: sessionData.topic_slug, sessionId: sessionData.session_id, journalId: committed.journalId,
    publish: async () => { projectionPublished = true; return true; }
  });
  assert.equal(projectionPublished, true, "a later publisher can reacquire the session lock after release");
  assert.equal(acquiredCount, 2, "both the importer and the later publisher acquired the lock in sequence");
  assert.equal(held.size, 0);
  assert.equal(fixture.session.files.has(".browser_agent_result_commit.json"), false, "the later publisher completes and clears the journal");
  console.log("Browser Agent result pipeline: a competing same-session import fails without mutation while the lock is held; the lock can be reacquired after release.");
}

async function main() {
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { locks: { request: async (_name, _options, callback) => callback({ name: "test-lock" }) } }
  });
  await verifyWorkerStateInitialization();
  await verifySessionLockContention();
  const fixture = await buildWorkspace();
  const sessionData = { topic_slug: "synthetic-topic", session_id: "session_synthetic" };
  const resultFile = { name: "seg_synthetic.r1.json", text: async () => JSON.stringify(fixture.result) };

  let importRecoveryTarget = null;
  const committed = await importAgentResult({
    rootHandle: fixture.root, topicSlug: "synthetic-topic", sessionId: "session_synthetic", resultFile, sessionData,
    onPendingCommit: async target => {
      assert.equal(fixture.session.files.has(".browser_agent_result_commit.json"), false,
        "the recovery target is persisted before the commit journal is created");
      importRecoveryTarget = target;
    }
  });
  assert.equal(committed.recovered, false);
  assert.deepEqual(importRecoveryTarget, {
    journalId: committed.journalId, topicSlug: "synthetic-topic", sessionId: "session_synthetic"
  }, "the recovery marker receives the exact journal and session identity");
  assert.equal(committed.workerState.version, 2);
  assert.equal(committed.workerState.analysis_revisions[0].snapshot_file, "segments/seg_synthetic.r1.json");
  assert.equal(committed.workerState.pending_items[0].analysis_source, "agent_session_result");
  assert.equal(fixture.inbox.files.has("seg_synthetic.webm"), true, "audio stays in inbox until projection is acknowledged");

  const priorJournalText = await (await (await fixture.session.getFileHandle(".browser_agent_result_commit.json")).getFile()).text();
  let retryRecoveryTarget = null;
  const retried = await importAgentResult({
    rootHandle: fixture.root, topicSlug: "synthetic-topic", sessionId: "session_synthetic", resultFile, sessionData,
    onPendingCommit: async target => {
      assert.equal(await (await (await fixture.session.getFileHandle(".browser_agent_result_commit.json")).getFile()).text(), priorJournalText,
        "an existing journal is marked before recovery mutates it");
      retryRecoveryTarget = target;
    }
  });
  assert.equal(retried.recovered, true, "retrying while a journal exists resumes the existing commit");
  assert.deepEqual(retryRecoveryTarget, {
    journalId: committed.journalId, topicSlug: "synthetic-topic", sessionId: "session_synthetic"
  }, "retry recovery retains the original commit identity");

  const recovered = await recoverPendingCommit({ rootHandle: fixture.root, topicSlug: "synthetic-topic", sessionId: "session_synthetic" });
  assert.equal(recovered.recovered, true);
  assert.equal(recovered.journalId, committed.journalId);
  let projectionPublished = false;
  const published = await publishPendingCommit({
    rootHandle: fixture.root, topicSlug: "synthetic-topic", sessionId: "session_synthetic", journalId: recovered.journalId,
    publish: async current => {
      assert.equal(current.snapshot.transcript_id, "seg_synthetic-r1");
      projectionPublished = true;
      await putFile(fixture.session, "dashboard_data.js", "window.__SESSION_DATA = {};\n");
      return true;
    }
  });
  assert.equal(projectionPublished, true, "dashboard projection callback runs before audio archive");
  assert.equal(published.journalId, recovered.journalId);
  const processed = await fixture.audio.getDirectoryHandle("processed");
  assert.equal(processed.files.has("seg_synthetic.webm"), true);
  assert.equal(processed.files.has("seg_synthetic.webm.source.json"), true);
  assert.equal(fixture.inbox.files.has("seg_synthetic.webm"), false);
  assert.equal(fixture.session.files.has(".browser_agent_result_commit.json"), false);

  await assert.rejects(() => importAgentResult({
    rootHandle: fixture.root, topicSlug: "synthetic-topic", sessionId: "session_synthetic", resultFile, sessionData
  }), /已匯入|已過期/);

  const staleFixture = await buildWorkspace();
  const staleResult = structuredClone(staleFixture.result);
  staleResult.transcript_revision = 2;
  const staleText = JSON.stringify(staleResult);
  const staleFile = { name: "seg_synthetic.r2.json", text: async () => staleText };
  const staleStateHandle = await staleFixture.session.getFileHandle("session_state.json");
  const staleStateBefore = await (await staleStateHandle.getFile()).text();
  await assert.rejects(() => importAgentResult({
    rootHandle: staleFixture.root, topicSlug: "synthetic-topic", sessionId: "session_synthetic", resultFile: staleFile, sessionData
  }), /stale|不符/);
  assert.equal(await staleFile.text(), staleText, "rejected source JSON remains unchanged for user correction or retry");
  assert.equal(await (await staleStateHandle.getFile()).text(), staleStateBefore, "stale result leaves Worker state unchanged");
  assert.equal(staleFixture.session.files.has(".browser_agent_result_commit.json"), false, "rejected stale data creates no journal");
  assert.equal(staleFixture.session.directories.get("segments").files.size, 0, "rejected stale data creates no analysis snapshot");
  assert.equal(staleFixture.inbox.files.has("seg_synthetic.webm"), true, "rejected stale result leaves source audio in inbox");

  const interruptedFixture = await buildWorkspace();
  const interruptedStateHandle = await interruptedFixture.session.getFileHandle("session_state.json");
  const interruptedStateBefore = await (await interruptedStateHandle.getFile()).text();
  interruptedStateHandle.failNextClose = true;
  let interruptedRecoveryTarget = null;
  await assert.rejects(() => importAgentResult({
    rootHandle: interruptedFixture.root, topicSlug: "synthetic-topic", sessionId: "session_synthetic",
    resultFile, sessionData,
    onPendingCommit: async target => { interruptedRecoveryTarget = target; }
  }), /synthetic interrupted write: session_state\.json/);
  assert.equal(await (await interruptedStateHandle.getFile()).text(), interruptedStateBefore,
    "interrupted Worker-state write leaves the previous valid state intact");
  const interruptedJournal = JSON.parse(await (await (await interruptedFixture.session.getFileHandle(".browser_agent_result_commit.json")).getFile()).text());
  assert.equal(interruptedRecoveryTarget.journalId, interruptedJournal.journal_id,
    "the persistent recovery target matches the exact journal left by the interrupted commit");
  assert.equal(interruptedJournal.stage, "snapshot_written", "journal records the exact recoverable commit boundary");
  assert.equal(interruptedFixture.inbox.files.has("seg_synthetic.webm"), true, "interrupted commit keeps the source audio in inbox");
  const interruptedJournalTextBeforeStalePublish = await (await (await interruptedFixture.session.getFileHandle(".browser_agent_result_commit.json")).getFile()).text();
  const interruptedSnapshot = await interruptedFixture.session.directories.get("segments").getFileHandle("seg_synthetic.r1.json");
  const interruptedSnapshotTextBeforeStalePublish = await (await interruptedSnapshot.getFile()).text();
  let staleProjectionPublished = false;
  await assert.rejects(() => publishPendingCommit({
    rootHandle: interruptedFixture.root, topicSlug: "synthetic-topic", sessionId: "session_synthetic",
    journalId: "seg_synthetic:r999",
    publish: async () => { staleProjectionPublished = true; return true; }
  }), /過期 projection/);
  assert.equal(staleProjectionPublished, false, "a stale publish identity never invokes the projection callback");
  assert.equal(await (await interruptedStateHandle.getFile()).text(), interruptedStateBefore,
    "a stale publish identity cannot recover the Worker-state write as a side effect");
  assert.equal(await (await (await interruptedSnapshot.getFile()).text()), interruptedSnapshotTextBeforeStalePublish,
    "a stale publish identity cannot rewrite the immutable snapshot");
  assert.equal(await (await (await interruptedFixture.session.getFileHandle(".browser_agent_result_commit.json")).getFile()).text(), interruptedJournalTextBeforeStalePublish,
    "a stale publish identity leaves its pending journal untouched");
  const interruptedRecovery = await recoverPendingCommit({
    rootHandle: interruptedFixture.root, topicSlug: "synthetic-topic", sessionId: "session_synthetic"
  });
  assert.equal(interruptedRecovery.workerState.version, 2, "reload recovery completes the journaled Worker-state commit");
  let interruptedProjectionPublished = false;
  await publishPendingCommit({
    rootHandle: interruptedFixture.root, topicSlug: "synthetic-topic", sessionId: "session_synthetic",
    journalId: interruptedRecovery.journalId,
    publish: async () => { interruptedProjectionPublished = true; return true; }
  });
  assert.equal(interruptedProjectionPublished, true, "recovered import publishes its dashboard projection before archive");
  const interruptedProcessed = await interruptedFixture.audio.getDirectoryHandle("processed");
  assert.equal(interruptedProcessed.files.has("seg_synthetic.webm"), true, "recovered import archives only after projection succeeds");
  assert.equal(interruptedFixture.session.files.has(".browser_agent_result_commit.json"), false, "completed recovery clears the journal");
  console.log("Browser Agent result pipeline: synthetic commit/recovery, hash-verified archive, duplicate and stale rejection, source preservation, and interrupted-write recovery passed.");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
