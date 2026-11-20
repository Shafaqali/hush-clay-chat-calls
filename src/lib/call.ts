import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { Json } from "@/integrations/supabase/types";
import type { CallRow, CallType } from "./call-format";

export type CallPeer = { id: string; name: string; avatar: string | null };
export type CallPhase = "idle" | "outgoing" | "incoming" | "connecting" | "active" | "ended";

export type CallState = {
  phase: CallPhase;
  callId: string | null;
  type: CallType;
  peer: CallPeer | null;
  iAmCaller: boolean;
  local: MediaStream | null;
  remote: MediaStream | null;
  muted: boolean;
  cameraOff: boolean;
  facing: "user" | "environment";
  startedAt: number | null;
  endStatus: string | null;
};

const ICE: RTCIceServer[] = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
const RING_TIMEOUT = 45_000;

const idle: CallState = {
  phase: "idle", callId: null, type: "voice", peer: null, iAmCaller: false, local: null, remote: null,
  muted: false, cameraOff: false, facing: "user", startedAt: null, endStatus: null,
};

let state: CallState = idle;
const subs = new Set<() => void>();
function set(patch: Partial<CallState>) {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
}
export const getCallState = () => state;
export function useCall() {
  return useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state, () => idle);
}
export const inCall = () => state.phase !== "idle" && state.phase !== "ended";

// ---- internals -------------------------------------------------------------
let me = "";
let pc: RTCPeerConnection | null = null;
let channel: RealtimeChannel | null = null;
let seen = new Set<string>();
let pendingIce: RTCIceCandidateInit[] = [];
let ringTimer: ReturnType<typeof setTimeout> | null = null;
let endTimer: ReturnType<typeof setTimeout> | null = null;
let tone: { stop: () => void } | null = null;

export function setCallUser(id: string) {
  me = id;
}

function playTone(kind: "ring" | "ringback") {
  stopTone();
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(ctx.destination);
    const osc = ctx.createOscillator();
    osc.frequency.value = kind === "ring" ? 660 : 440;
    osc.connect(gain);
    osc.start();
    let on = false;
    const beat = setInterval(() => {
      on = !on;
      gain.gain.setTargetAtTime(on ? (kind === "ring" ? 0.18 : 0.08) : 0, ctx.currentTime, 0.02);
      if (kind === "ring" && on && "vibrate" in navigator) navigator.vibrate?.([400, 200, 400]);
    }, kind === "ring" ? 900 : 1600);
    tone = {
      stop: () => {
        clearInterval(beat);
        try { osc.stop(); ctx.close(); } catch { /* ignore */ }
        navigator.vibrate?.(0);
      },
    };
  } catch {
    tone = null;
  }
}
function stopTone() {
  tone?.stop();
  tone = null;
}

async function getMedia(type: CallType, facing: "user" | "environment" = "user") {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't make calls. Open the app in Chrome or Safari.");
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video: type === "video" ? { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } } : false,
    });
  } catch (e) {
    const name = (e as DOMException)?.name;
    if (name === "NotAllowedError") throw new Error(type === "video" ? "Allow camera and microphone to make video calls." : "Allow microphone access to make calls.");
    if (name === "NotFoundError") throw new Error(type === "video" ? "No camera or microphone found." : "No microphone found.");
    throw new Error("Couldn't start your microphone or camera.");
  }
}

async function sendSignal(kind: "offer" | "answer" | "ice", payload: unknown) {
  if (!state.callId) return;
  const { error } = await supabase.from("call_signals").insert({ call_id: state.callId, sender_id: me, kind, payload: payload as Json });
  if (error) console.warn("call signal failed", kind, error.message);
}

function createPeer(local: MediaStream) {
  const peer = new RTCPeerConnection({ iceServers: ICE });
  local.getTracks().forEach((t) => peer.addTrack(t, local));
  const remote = new MediaStream();
  set({ remote });
  peer.ontrack = (e) => {
    e.streams[0]?.getTracks().forEach((t) => {
      if (!remote.getTracks().includes(t)) remote.addTrack(t);
    });
    set({ remote });
  };
  peer.onicecandidate = (e) => {
    if (e.candidate) void sendSignal("ice", e.candidate.toJSON());
  };
  const markActive = () => {
    if (pc !== peer || state.phase === "active" || state.phase === "ended" || state.phase === "idle") return;
    stopTone();
    if (ringTimer) clearTimeout(ringTimer);
    set({ phase: "active", startedAt: Date.now() });
  };
  peer.onconnectionstatechange = () => {
    const s = peer.connectionState;
    if (s === "connected") markActive();
    else if (s === "failed") void hangUp("failed");
  };
  peer.oniceconnectionstatechange = () => {
    const s = peer.iceConnectionState;
    if (s === "connected" || s === "completed") markActive();
  };
  pc = peer;
  return peer;
}

async function flushIce() {
  if (!pc?.remoteDescription) return;
  const list = pendingIce;
  pendingIce = [];
  for (const c of list) {
    try { await pc.addIceCandidate(c); } catch { /* stale candidate */ }
  }
}

async function handleSignal(row: { id: string; sender_id: string; kind: string; payload: unknown }) {
  if (seen.has(row.id) || row.sender_id === me || !pc) return;
  seen.add(row.id);
  if (row.kind === "offer" && !state.iAmCaller) {
    await pc.setRemoteDescription(row.payload as RTCSessionDescriptionInit);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await sendSignal("answer", { type: answer.type, sdp: answer.sdp });
    await flushIce();
  } else if (row.kind === "answer" && state.iAmCaller && !pc.currentRemoteDescription) {
    await pc.setRemoteDescription(row.payload as RTCSessionDescriptionInit);
    await flushIce();
  } else if (row.kind === "ice") {
    pendingIce.push(row.payload as RTCIceCandidateInit);
    await flushIce();
  }
}

function listen(callId: string) {
  channel = supabase
    .channel(`call-${callId}-${Math.random().toString(36).slice(2)}`)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "call_signals", filter: `call_id=eq.${callId}` }, (p) => {
      void handleSignal(p.new as { id: string; sender_id: string; kind: string; payload: unknown });
    })
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "calls", filter: `id=eq.${callId}` }, (p) => {
      const c = p.new as CallRow;
      if (c.status === "accepted" && state.iAmCaller && state.phase === "outgoing") {
        if (ringTimer) clearTimeout(ringTimer);
        stopTone();
        const live = pc && (pc.connectionState === "connected" || pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed");
        set(live ? { phase: "active", startedAt: Date.now() } : { phase: "connecting" });
      } else if (c.status !== "ringing" && c.status !== "accepted") {
        finish(c.status);
      }
    });
  return new Promise<void>((resolve) => {
    channel!.subscribe((s) => {
      if (s === "SUBSCRIBED") resolve();
    });
    setTimeout(resolve, 4000);
  });
}

function cleanup() {
  stopTone();
  if (ringTimer) clearTimeout(ringTimer);
  ringTimer = null;
  state.local?.getTracks().forEach((t) => t.stop());
  try { pc?.close(); } catch { /* ignore */ }
  pc = null;
  if (channel) supabase.removeChannel(channel);
  channel = null;
  seen = new Set();
  pendingIce = [];
}

function finish(status: string) {
  if (state.phase === "idle" || state.phase === "ended") return;
  cleanup();
  set({ phase: "ended", endStatus: status, local: null, remote: null });
  if (endTimer) clearTimeout(endTimer);
  endTimer = setTimeout(() => {
    if (state.phase === "ended") set({ ...idle });
  }, 1800);
}

// ---- public actions --------------------------------------------------------
export async function startCall(conversationId: string, type: CallType, peer: CallPeer) {
  if (inCall()) throw new Error("You're already on a call.");
  const local = await getMedia(type);
  set({ ...idle, phase: "outgoing", type, peer, iAmCaller: true, local });
  try {
    const { data, error } = await supabase.rpc("start_call", { p_conversation: conversationId, p_type: type });
    if (error) throw new Error(error.message);
    const callId = data as string;
    set({ callId });
    await listen(callId);
    const peerConn = createPeer(local);
    const offer = await peerConn.createOffer();
    await peerConn.setLocalDescription(offer);
    await sendSignal("offer", { type: offer.type, sdp: offer.sdp });
    playTone("ringback");
    ringTimer = setTimeout(() => {
      if (state.phase === "outgoing") void supabase.rpc("set_call_status", { p_call: callId, p_status: "missed" }).then(() => finish("missed"));
    }, RING_TIMEOUT);
  } catch (e) {
    cleanup();
    set({ ...idle });
    throw e;
  }
}

/** Called when a new ringing call for me shows up. */
export function receiveCall(c: CallRow, peer: CallPeer) {
  if (c.callee_id !== me || c.status !== "ringing") return;
  if (state.callId === c.id) return;
  if (inCall()) {
    void supabase.rpc("set_call_status", { p_call: c.id, p_status: "declined" });
    return;
  }
  if (endTimer) clearTimeout(endTimer);
  set({ ...idle, phase: "incoming", callId: c.id, type: c.call_type as CallType, peer, iAmCaller: false });
  playTone("ring");
  // Watch for the caller giving up before I answer
  void listen(c.id);
  ringTimer = setTimeout(() => {
    if (state.phase === "incoming" && state.callId === c.id) finish("missed");
  }, RING_TIMEOUT + 5000);
}

export async function acceptCall(asVoice = false) {
  if (state.phase !== "incoming" || !state.callId) return;
  const callId = state.callId;
  stopTone();
  if (ringTimer) clearTimeout(ringTimer);
  const type: CallType = asVoice ? "voice" : state.type;
  let local: MediaStream;
  try {
    local = await getMedia(type);
  } catch (e) {
    await hangUp();
    throw e;
  }
  set({ phase: "connecting", local, type, cameraOff: type !== "video" && state.type === "video" });
  const { data: status, error } = await supabase.rpc("set_call_status", { p_call: callId, p_status: "accepted" });
  if (error || status !== "accepted") {
    finish((status as string) ?? "ended");
    return;
  }
  createPeer(local);
  const { data: rows } = await supabase.from("call_signals").select("id, sender_id, kind, payload").eq("call_id", callId).order("created_at");
  const sorted = [...(rows ?? [])].sort((a, b) => (a.kind === "offer" ? -1 : b.kind === "offer" ? 1 : 0));
  for (const r of sorted) await handleSignal(r);
}

export async function hangUp(reason?: "failed") {
  const id = state.callId;
  const phase = state.phase;
  if (phase === "idle" || phase === "ended") return;
  let status = reason ?? "ended";
  if (id) {
    const { data } = await supabase.rpc("set_call_status", { p_call: id, p_status: phase === "incoming" ? "declined" : "ended" });
    if (!reason && typeof data === "string") status = data;
  }
  finish(status);
}

export function toggleMute() {
  const muted = !state.muted;
  state.local?.getAudioTracks().forEach((t) => (t.enabled = !muted));
  set({ muted });
}

export function toggleCamera() {
  const cameraOff = !state.cameraOff;
  state.local?.getVideoTracks().forEach((t) => (t.enabled = !cameraOff));
  set({ cameraOff });
}

export async function flipCamera() {
  if (!pc || !state.local || state.type !== "video") return;
  const facing = state.facing === "user" ? "environment" : "user";
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing } });
    const track = s.getVideoTracks()[0];
    if (!track) return;
    const sender = pc.getSenders().find((x) => x.track?.kind === "video");
    await sender?.replaceTrack(track);
    state.local.getVideoTracks().forEach((t) => {
      t.stop();
      state.local!.removeTrack(t);
    });
    state.local.addTrack(track);
    track.enabled = !state.cameraOff;
    set({ facing, local: state.local });
  } catch {
    /* device has one camera */
  }
}
