import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, PermissionsAndroid, Platform } from "react-native";
import Constants from "expo-constants";
import InCallManager from "react-native-incall-manager";
import type {
  MediaStream,
  RTCIceCandidate,
  RTCPeerConnection,
} from "react-native-webrtc";

import { createAuthenticatedWebSocket, getChatWebSocketUrl } from "@/src/api/client";
import { useAuthStore } from "@/src/api/store/authStore";
import {
  CallType,
  getMatches,
  normalizeMatchesResponse,
  sendCallSignal,
} from "@/src/api/chat";

type WebRTCLibrary = typeof import("react-native-webrtc");
let webRtc: WebRTCLibrary | null = null;

if (Platform.OS !== "web") {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    webRtc = require("react-native-webrtc") as WebRTCLibrary;
  } catch {
    webRtc = null;
  }
}

const mediaDevices = webRtc?.mediaDevices;
const RTCIceCandidateCtor = webRtc?.RTCIceCandidate;
const RTCPeerConnectionCtor = webRtc?.RTCPeerConnection;
const RTCSessionDescriptionCtor = webRtc?.RTCSessionDescription;

export type CallDirection = "incoming" | "outgoing";
export type CallPhase =
  | "idle"
  | "preparing"
  | "calling"
  | "ringing"
  | "connecting"
  | "connected"
  | "rejected"
  | "ended"
  | "failed";

export const CALL_UI_STATES = {
  IDLE: "IDLE",
  CONNECTING: "CONNECTING",
  RINGING: "RINGING",
  CONNECTED: "CONNECTED",
  RECONNECTING: "RECONNECTING",
  FAILED: "FAILED",
  ENDED: "ENDED",
} as const;

export type CallUiState = (typeof CALL_UI_STATES)[keyof typeof CALL_UI_STATES];

type CallUiModel = {
  state: CallUiState;
  title: string;
  subtitle: string;
  showStatusCard: boolean;
  showSpinner: boolean;
  showPulsingDots: boolean;
  controlsDisabled: boolean;
  showFailureActions: boolean;
  showEndedAction: boolean;
};

export type CallSignalingStatus =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "offline";

type SignalPayload = Record<string, unknown>;
type PeerConnectionWithHandlers = RTCPeerConnection & {
  onicecandidate: ((event: { candidate: RTCIceCandidate | null }) => void) | null;
  onconnectionstatechange: (() => void) | null;
  ontrack: ((event: { streams: MediaStream[] }) => void) | null;
};

type UseCallSessionParams = {
  matchId: string;
  callId: string;
  callType: CallType;
  direction: CallDirection;
  remoteName?: string;
  remotePhoto?: string;
  remoteVerified?: boolean;
  autoAnswer?: boolean;
  onExit: () => void;
};

const DEFAULT_ICE_SERVERS = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];

const MEDIA_INIT_TIMEOUT_MS = 12000;
const OUTGOING_CALL_TIMEOUT_MS = 30000;
const CALL_SIGNAL_RECONNECT_BASE_DELAY_MS = 900;
const CALL_SIGNAL_RECONNECT_MAX_DELAY_MS = 6000;
const CALL_SIGNAL_RECONNECT_MAX_ATTEMPTS = 6;
const CALL_SIGNAL_HTTP_RETRY_ATTEMPTS = 2;
const CALL_SIGNAL_HTTP_RETRY_DELAY_MS = 350;
const CALL_SIGNAL_RESUME_DELAY_MS = 260;

const waitFor = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

const isTerminalCallPhase = (phase: CallPhase) =>
  phase === "rejected" || phase === "ended" || phase === "failed";

const isTransientCallSignalError = (error: unknown) => {
  const anyError = error as { code?: string; message?: string; response?: unknown } | null;
  const code = String(anyError?.code || "").toLowerCase();
  const message = String(anyError?.message || "").toLowerCase();

  return (
    !anyError?.response ||
    code === "err_network" ||
    code === "econnaborted" ||
    message.includes("network error") ||
    message.includes("network request failed") ||
    message.includes("socket hang up") ||
    message.includes("timeout") ||
    message.includes("timed out")
  );
};

const getIceServers = () => {
  const extra = Constants.expoConfig?.extra as
    | { turnServers?: { urls: string | string[]; username?: string; credential?: string }[] }
    | undefined;

  if (Array.isArray(extra?.turnServers) && extra.turnServers.length > 0) {
    return [...extra.turnServers, ...DEFAULT_ICE_SERVERS];
  }

  return DEFAULT_ICE_SERVERS;
};

const formatDuration = (seconds: number) => {
  const mins = Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0");
  const secs = Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0");
  return `${mins}:${secs}`;
};

const formatEndedDuration = (seconds: number) => {
  if (!seconds || seconds <= 0) {
    return "0s";
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  if (mins <= 0) {
    return `${secs}s`;
  }
  return `${mins}m ${secs}s`;
};

const mapCallErrorToFriendlyMessage = (error: unknown) => {
  const anyError = error as
    | {
        message?: string;
        code?: string;
        response?: { status?: number; data?: { detail?: string } };
      }
    | string
    | null
    | undefined;

  const responseStatus = Number((anyError as any)?.response?.status || 0);
  const code = String((anyError as any)?.code || "").toLowerCase();
  const message =
    typeof anyError === "string"
      ? anyError.toLowerCase()
      : String((anyError as any)?.message || (anyError as any)?.response?.data?.detail || "").toLowerCase();

  if (responseStatus === 403 || message.includes("403") || message.includes("forbidden")) {
    return "Connection blocked. Try again.";
  }
  if (message.includes("timeout") || message.includes("timed out") || code === "econnaborted") {
    return "Connection timed out";
  }
  if (
    code === "err_network" ||
    message.includes("network") ||
    message.includes("offline") ||
    message.includes("internet") ||
    message.includes("socket")
  ) {
    return "Check your internet connection";
  }

  return "Couldn't connect. Check your internet.";
};

export function useCallSession({
  matchId,
  callId,
  callType,
  direction,
  remoteName,
  remotePhoto,
  remoteVerified,
  autoAnswer = false,
  onExit,
}: UseCallSessionParams) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const initialPhase: CallPhase = direction === "incoming" ? "ringing" : "preparing";
  const [phase, setPhase] = useState<CallPhase>(initialPhase);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [speakerOn, setSpeakerOn] = useState(callType === "video");
  const [muted, setMuted] = useState(false);
  const [videoEnabled, setVideoEnabled] = useState(callType === "video");
  const [usingFrontCamera, setUsingFrontCamera] = useState(true);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [resolvedRemoteName, setResolvedRemoteName] = useState(remoteName || "Campus match");
  const [resolvedRemotePhoto, setResolvedRemotePhoto] = useState(remotePhoto || "");
  const [resolvedRemoteVerified, setResolvedRemoteVerified] = useState(!!remoteVerified);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [signalingStatus, setSignalingStatus] =
    useState<CallSignalingStatus>("connecting");
  const [signalingReconnectAttempt, setSignalingReconnectAttempt] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const peerRef = useRef<PeerConnectionWithHandlers | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localStreamPromiseRef = useRef<Promise<MediaStream> | null>(null);
  const peerConnectionPromiseRef = useRef<Promise<PeerConnectionWithHandlers> | null>(null);
  const pendingIceCandidatesRef = useRef<RTCIceCandidate[]>([]);
  const durationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connectedSignalSentRef = useRef(false);
  const endedRef = useRef(false);
  const phaseRef = useRef<CallPhase>(initialPhase);
  const sessionAttemptRef = useRef(0);
  const signalingReconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const replaySignalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const disconnectedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localIceCandidatesRef = useRef<SignalPayload[]>([]);
  const answeringRef = useRef(false);
  const connectSocketRef = useRef<(attempt?: number) => void>(() => {});
  const socketManuallyClosedRef = useRef(false);
  const incomingRingtoneActiveRef = useRef(false);
  const outgoingRingbackActiveRef = useRef(false);
  const [sessionAttempt, setSessionAttempt] = useState(0);

  const logCall = useCallback(
    (event: string, details?: Record<string, unknown>) => {
      if (!__DEV__) return;
      console.log("[call]", {
        event,
        matchId,
        callId,
        callType,
        direction,
        phase: phaseRef.current,
        ...(details || {}),
      });
    },
    [callId, callType, direction, matchId]
  );

  const setCallPhase = useCallback(
    (nextPhase: CallPhase, context?: Record<string, unknown>) => {
      if (phaseRef.current !== nextPhase) {
        logCall("phase", {
          from: phaseRef.current,
          to: nextPhase,
          ...(context || {}),
        });
      }
      phaseRef.current = nextPhase;
      setPhase(nextPhase);
    },
    [logCall]
  );

  const callLabel = useMemo(() => {
    if (phase === "connected") {
      return formatDuration(durationSeconds);
    }

    if (phase === "preparing") return callType === "video" ? "Connecting video..." : "Setting up your call...";
    if (phase === "calling") return "Calling...";
    if (phase === "ringing") return "Ringing...";
    if (phase === "connecting") return "Connecting...";
    if (phase === "rejected") return "Call declined";
    if (phase === "ended") return "Call ended";
    if (phase === "failed") return "Call failed";
    return "Setting up your call...";
  }, [callType, durationSeconds, phase]);

  const uiState = useMemo<CallUiState>(() => {
    if (phase === "failed") {
      return CALL_UI_STATES.FAILED;
    }
    if (phase === "ended" || phase === "rejected") {
      return CALL_UI_STATES.ENDED;
    }
    if (phase === "connected") {
      return CALL_UI_STATES.CONNECTED;
    }
    if (signalingStatus === "reconnecting") {
      return CALL_UI_STATES.RECONNECTING;
    }
    if (phase === "calling" || phase === "ringing") {
      return CALL_UI_STATES.RINGING;
    }
    if (phase === "preparing" || phase === "connecting") {
      return CALL_UI_STATES.CONNECTING;
    }
    return CALL_UI_STATES.IDLE;
  }, [phase, signalingStatus]);

  const uiModel = useMemo<CallUiModel>(() => {
    if (uiState === CALL_UI_STATES.CONNECTING) {
      return {
        state: uiState,
        title: "Connecting...",
        subtitle: "Setting up secure connection",
        showStatusCard: true,
        showSpinner: false,
        showPulsingDots: true,
        controlsDisabled: true,
        showFailureActions: false,
        showEndedAction: false,
      };
    }

    if (uiState === CALL_UI_STATES.RINGING) {
      return {
        state: uiState,
        title: "Ringing...",
        subtitle: "Waiting for answer",
        showStatusCard: true,
        showSpinner: false,
        showPulsingDots: true,
        controlsDisabled: true,
        showFailureActions: false,
        showEndedAction: false,
      };
    }

    if (uiState === CALL_UI_STATES.CONNECTED) {
      return {
        state: uiState,
        title: "In call",
        subtitle: formatDuration(durationSeconds),
        showStatusCard: true,
        showSpinner: false,
        showPulsingDots: false,
        controlsDisabled: false,
        showFailureActions: false,
        showEndedAction: false,
      };
    }

    if (uiState === CALL_UI_STATES.RECONNECTING) {
      return {
        state: uiState,
        title: "Reconnecting...",
        subtitle: "Trying to restore connection",
        showStatusCard: true,
        showSpinner: true,
        showPulsingDots: false,
        controlsDisabled: true,
        showFailureActions: false,
        showEndedAction: false,
      };
    }

    if (uiState === CALL_UI_STATES.FAILED) {
      return {
        state: uiState,
        title: "Call failed",
        subtitle: errorMessage || "Couldn't connect. Check your internet.",
        showStatusCard: true,
        showSpinner: false,
        showPulsingDots: false,
        controlsDisabled: true,
        showFailureActions: true,
        showEndedAction: false,
      };
    }

    if (uiState === CALL_UI_STATES.ENDED) {
      return {
        state: uiState,
        title: "Call ended",
        subtitle: `Duration: ${formatEndedDuration(durationSeconds)}`,
        showStatusCard: true,
        showSpinner: false,
        showPulsingDots: false,
        controlsDisabled: true,
        showFailureActions: false,
        showEndedAction: direction === "outgoing",
      };
    }

    return {
      state: CALL_UI_STATES.IDLE,
      title: "Connecting...",
      subtitle: "Setting up secure connection",
      showStatusCard: false,
      showSpinner: false,
      showPulsingDots: false,
      controlsDisabled: true,
      showFailureActions: false,
      showEndedAction: false,
    };
  }, [direction, durationSeconds, errorMessage, uiState]);

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const clearReplaySignalTimer = useCallback(() => {
    if (replaySignalTimerRef.current) {
      clearTimeout(replaySignalTimerRef.current);
      replaySignalTimerRef.current = null;
    }
  }, []);

  const clearDisconnectedTimer = useCallback(() => {
    if (disconnectedTimerRef.current) {
      clearTimeout(disconnectedTimerRef.current);
      disconnectedTimerRef.current = null;
    }
  }, []);

  const stopDurationTimer = useCallback(() => {
    if (durationTimerRef.current) {
      clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }
  }, []);

  const startDurationTimer = useCallback(() => {
    stopDurationTimer();
    const startedAt = Date.now();
    durationTimerRef.current = setInterval(() => {
      setDurationSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
  }, [stopDurationTimer]);

  const stopOutgoingTimeout = useCallback(() => {
    if (timeoutTimerRef.current) {
      clearTimeout(timeoutTimerRef.current);
      timeoutTimerRef.current = null;
    }
  }, []);

  const requestPermissions = useCallback(async () => {
    if (Platform.OS === "web") {
      logCall("permissions-skipped", { platform: "web" });
      return false;
    }

    if (Platform.OS !== "android") {
      logCall("permissions-native-managed", { platform: Platform.OS });
      return true;
    }

    const permissions = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO];
    if (callType === "video") {
      permissions.push(PermissionsAndroid.PERMISSIONS.CAMERA);
    }

    logCall("permissions-requested", { permissions });
    const result = await PermissionsAndroid.requestMultiple(permissions);
    const granted = permissions.every(
      (permission) => result[permission] === PermissionsAndroid.RESULTS.GRANTED
    );
    logCall(granted ? "permissions-granted" : "permissions-denied", { result });
    return granted;
  }, [callType, logCall]);

  const emitSignal = useCallback(
    async (
      action: Parameters<typeof sendCallSignal>[1]["action"],
      payload?: SignalPayload
    ) => {
      const params = {
        action,
        call_type: callType,
        call_id: callId,
        payload,
      };

      const socket = wsRef.current;
      if (socket && socket.readyState === WebSocket.OPEN) {
        logCall("signal-sent", { action, transport: "ws" });
        socket.send(JSON.stringify({ type: "call", ...params }));
        return;
      }

      let attempt = 0;
      while (attempt < CALL_SIGNAL_HTTP_RETRY_ATTEMPTS) {
        try {
          logCall("signal-sent", {
            action,
            transport: "http",
            attempt: attempt + 1,
          });
          await sendCallSignal(matchId, params);
          return;
        } catch (error) {
          attempt += 1;
          if (
            attempt >= CALL_SIGNAL_HTTP_RETRY_ATTEMPTS ||
            !isTransientCallSignalError(error)
          ) {
            throw error;
          }
          await waitFor(CALL_SIGNAL_HTTP_RETRY_DELAY_MS * attempt);
        }
      }
    },
    [callId, callType, logCall, matchId]
  );

  const flushLocalIceCandidates = useCallback(async () => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    const queued = localIceCandidatesRef.current.splice(0);
    for (const candidate of queued) {
      try {
        await emitSignal("ice", candidate);
      } catch {
        localIceCandidatesRef.current.unshift(candidate);
        break;
      }
    }
  }, [emitSignal]);

  const cleanupPeerConnection = useCallback(() => {
    const peer = peerRef.current;
    peerRef.current = null;
    peerConnectionPromiseRef.current = null;
    pendingIceCandidatesRef.current = [];
    connectedSignalSentRef.current = false;

    if (!peer) return;

    peer.onicecandidate = null;
    peer.onconnectionstatechange = null;
    peer.ontrack = null;
    peer.close();
    logCall("peer-cleaned");
  }, [logCall]);

  const cleanupMedia = useCallback(() => {
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    localStreamPromiseRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);
    logCall("media-cleaned");
  }, [logCall]);

  const stopCallTones = useCallback(() => {
    try {
      InCallManager.stopRingback();
      InCallManager.stopRingtone();
    } catch {
      // Ignore native tone cleanup errors.
    } finally {
      incomingRingtoneActiveRef.current = false;
      outgoingRingbackActiveRef.current = false;
    }
  }, []);

  const startIncomingRingtone = useCallback(() => {
    if (incomingRingtoneActiveRef.current) {
      return;
    }

    stopCallTones();
    try {
      InCallManager.startRingtone("_DEFAULT_", 0, "default", 30);
      incomingRingtoneActiveRef.current = true;
    } catch {
      // Ignore ringtone start errors.
    }
  }, [stopCallTones]);

  const startOutgoingRingback = useCallback(() => {
    if (outgoingRingbackActiveRef.current) {
      return;
    }

    stopCallTones();
    try {
      InCallManager.start({
        media: callType === "video" ? "video" : "audio",
        ringback: "_DEFAULT_",
      });
      InCallManager.setForceSpeakerphoneOn(callType === "video");
      outgoingRingbackActiveRef.current = true;
    } catch {
      // Ignore ringback startup errors.
    }
  }, [callType, stopCallTones]);

  const stopAudioState = useCallback(() => {
    stopCallTones();
    try {
      InCallManager.stop();
    } catch {
      // Ignore native cleanup errors.
    }
  }, [stopCallTones]);

  const teardown = useCallback(
    (
      nextPhase: Extract<CallPhase, "rejected" | "ended" | "failed">,
      nextError?: string | null
    ) => {
      if (endedRef.current && phaseRef.current === nextPhase && nextPhase === "ended") {
        return;
      }

      endedRef.current = true;
      logCall("teardown", {
        nextPhase,
        reason: nextError || null,
      });
      const friendlyError = nextError ? mapCallErrorToFriendlyMessage(nextError) : null;
      setCallPhase(nextPhase, nextError ? { reason: nextError } : undefined);
      setErrorMessage(friendlyError);
      setSignalingStatus("offline");
      setSignalingReconnectAttempt(0);
      clearReconnectTimer();
      clearReplaySignalTimer();
      stopOutgoingTimeout();
      stopDurationTimer();
      clearDisconnectedTimer();
      stopAudioState();
      cleanupPeerConnection();
      cleanupMedia();
      localIceCandidatesRef.current = [];

      if (nextPhase === "ended" || nextPhase === "rejected") {
        setTimeout(() => {
          onExit();
        }, 2400);
        return;
      }

      if (nextPhase !== "failed") {
        setTimeout(() => {
          onExit();
        }, 650);
      }
    },
    [
      cleanupMedia,
      cleanupPeerConnection,
      clearReconnectTimer,
      clearReplaySignalTimer,
      logCall,
      onExit,
      setCallPhase,
      stopAudioState,
      stopDurationTimer,
      stopOutgoingTimeout,
      clearDisconnectedTimer,
    ]
  );

  const syncSpeakerState = useCallback(
    (enabled: boolean) => {
      try {
        InCallManager.setForceSpeakerphoneOn(callType === "video" ? true : enabled);
      } catch {
        // Ignore speaker routing errors.
      }
    },
    [callType]
  );

  const startConnectedAudio = useCallback(() => {
    try {
      stopCallTones();
      InCallManager.start({ media: callType === "video" ? "video" : "audio" });
      syncSpeakerState(speakerOn);
      InCallManager.setMicrophoneMute(muted);
    } catch {
      // Ignore audio-session initialization errors.
    }
  }, [callType, muted, speakerOn, stopCallTones, syncSpeakerState]);

  const markConnected = useCallback(() => {
    clearDisconnectedTimer();
    setCallPhase("connected");
    setSignalingStatus("connected");
    setSignalingReconnectAttempt(0);
    startConnectedAudio();
    startDurationTimer();
    if (!connectedSignalSentRef.current) {
      connectedSignalSentRef.current = true;
      void emitSignal("connected");
    }
    logCall("remote-stream-attached");
  }, [clearDisconnectedTimer, emitSignal, logCall, setCallPhase, startConnectedAudio, startDurationTimer]);

  const ensureLocalStream = useCallback(async () => {
    if (!mediaDevices) {
      throw new Error("Calling is only supported on iOS/Android development builds.");
    }

    if (localStreamRef.current) {
      return localStreamRef.current;
    }

    if (localStreamPromiseRef.current) {
      return localStreamPromiseRef.current;
    }

    const attemptId = sessionAttemptRef.current;
    const initPromise = (async () => {
      logCall("local-stream-requested");
      const granted = await requestPermissions();
      if (!granted) {
        throw new Error(
          callType === "video"
            ? "Camera and microphone permissions are required for video calls."
            : "Microphone permission is required for voice calls."
        );
      }

      const videoConstraints =
        callType === "video"
          ? {
              facingMode: usingFrontCamera ? "user" : "environment",
              width: { ideal: 640 },
              height: { ideal: 960 },
              frameRate: { ideal: 24, max: 30 },
            }
          : false;

      let timedOut = false;
      const mediaPromise = mediaDevices.getUserMedia({
        audio: true,
        video: videoConstraints,
      });
      mediaPromise
        .then((lateStream) => {
          if (!timedOut || attemptId !== sessionAttemptRef.current) return;
          lateStream.getTracks().forEach((track) => track.stop());
        })
        .catch(() => {
          // Ignore late getUserMedia failures; the main flow handles them.
        });

      let mediaTimeoutHandle: ReturnType<typeof setTimeout> | null = null;
      try {
        const stream = (await Promise.race([
          mediaPromise,
          new Promise<never>((_, reject) => {
            mediaTimeoutHandle = setTimeout(() => {
              timedOut = true;
              reject(
                new Error(
                  callType === "video"
                    ? "Camera setup is taking too long. Please retry."
                    : "Microphone setup is taking too long. Please retry."
                )
              );
            }, MEDIA_INIT_TIMEOUT_MS);
          }),
        ])) as MediaStream;

        if (attemptId !== sessionAttemptRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          throw new Error("Call setup was restarted.");
        }

        localStreamRef.current = stream;
        setLocalStream(stream);
        logCall("local-stream-created", {
          streamId: typeof stream.id === "string" ? stream.id : "local",
          audioTracks: stream.getAudioTracks().length,
          videoTracks: stream.getVideoTracks().length,
        });
        return stream;
      } finally {
        if (mediaTimeoutHandle) {
          clearTimeout(mediaTimeoutHandle);
        }
      }
    })().catch((error) => {
      logCall("local-stream-failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    });

    localStreamPromiseRef.current = initPromise;

    try {
      return await initPromise;
    } finally {
      if (localStreamPromiseRef.current === initPromise) {
        localStreamPromiseRef.current = null;
      }
    }
  }, [callType, logCall, requestPermissions, usingFrontCamera]);

  const flushPendingIceCandidates = useCallback(async () => {
    const peer = peerRef.current;
    if (!peer || !peer.remoteDescription) return;

    while (pendingIceCandidatesRef.current.length > 0) {
      const candidate = pendingIceCandidatesRef.current.shift();
      if (!candidate) continue;
      try {
        await peer.addIceCandidate(candidate);
      } catch {
        // Ignore malformed candidates.
      }
    }
  }, []);

  const ensurePeerConnection = useCallback(async () => {
    if (!RTCPeerConnectionCtor) {
      throw new Error("Calling is only supported on iOS/Android development builds.");
    }

    if (peerRef.current) {
      return peerRef.current;
    }

    if (peerConnectionPromiseRef.current) {
      return peerConnectionPromiseRef.current;
    }

    const peerPromise = (async () => {
      const stream = await ensureLocalStream();
      logCall("peer-connection-creating");
      const peer = new RTCPeerConnectionCtor({
        iceServers: getIceServers(),
      }) as PeerConnectionWithHandlers;

      stream.getTracks().forEach((track) => {
        peer.addTrack(track, stream);
      });

      peer.onicecandidate = (event: { candidate: RTCIceCandidate | null }) => {
        if (!event.candidate) return;
        logCall("ice-candidate-sent");
        const candidate = event.candidate.toJSON() as SignalPayload;
        void emitSignal("ice", candidate).catch(() => {
          localIceCandidatesRef.current.push(candidate);
          logCall("ice-candidate-queued-for-retry");
        });
      };

      peer.ontrack = (event: { streams: MediaStream[] }) => {
        const [streamFromTrack] = event.streams;
        if (streamFromTrack) {
          setRemoteStream(streamFromTrack);
          markConnected();
        }
      };

      peer.onconnectionstatechange = () => {
        const connectionState = peer.connectionState;
        logCall("peer-connection-state", { connectionState });
        if (connectionState === "connected") {
          markConnected();
          return;
        }

        if (connectionState === "failed") {
          void emitSignal("fail", { reason: "peer_connection_failed" });
          teardown("failed", "Connection failed");
          return;
        }

        if (connectionState === "disconnected") {
          setSignalingStatus("reconnecting");
          clearDisconnectedTimer();
          disconnectedTimerRef.current = setTimeout(() => {
            disconnectedTimerRef.current = null;
            if (peer.connectionState === "disconnected") {
              teardown("failed", "Connection was lost");
            }
          }, 10000);
          return;
        }

        if (connectionState === "closed") {
          teardown("ended");
        }
      };

      peerRef.current = peer;
      logCall("peer-connection-created");
      return peer;
    })().catch((error) => {
      logCall("peer-connection-failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    });

    peerConnectionPromiseRef.current = peerPromise;

    try {
      return await peerPromise;
    } finally {
      if (peerConnectionPromiseRef.current === peerPromise) {
        peerConnectionPromiseRef.current = null;
      }
    }
  }, [clearDisconnectedTimer, emitSignal, ensureLocalStream, logCall, markConnected, setSignalingStatus, teardown]);

  const handleRemoteOffer = useCallback(async (payload: SignalPayload) => {
    if (!RTCSessionDescriptionCtor) {
      throw new Error("Calling is only supported on iOS/Android development builds.");
    }

    logCall("offer-received");
    const peer = await ensurePeerConnection();
    const type = typeof payload.type === "string" ? payload.type : "offer";
    const sdp = typeof payload.sdp === "string" ? payload.sdp : "";
    if (!sdp) {
      throw new Error("Missing offer SDP.");
    }
    if (
      peer.remoteDescription?.type === type &&
      peer.remoteDescription?.sdp === sdp
    ) {
      logCall("offer-duplicate-ignored");
      return;
    }

    await peer.setRemoteDescription(new RTCSessionDescriptionCtor({ type, sdp }));
    await flushPendingIceCandidates();

    const answer = await peer.createAnswer();
    await peer.setLocalDescription(answer);
    logCall("answer-created");
    setCallPhase("connecting");
    await emitSignal("answer", {
      type: answer.type,
      sdp: answer.sdp,
    });
  }, [emitSignal, ensurePeerConnection, flushPendingIceCandidates, logCall, setCallPhase]);

  const handleRemoteAnswer = useCallback(async (payload: SignalPayload) => {
    if (!RTCSessionDescriptionCtor) {
      throw new Error("Calling is only supported on iOS/Android development builds.");
    }

    logCall("answer-received");
    const peer = await ensurePeerConnection();
    const type = typeof payload.type === "string" ? payload.type : "answer";
    const sdp = typeof payload.sdp === "string" ? payload.sdp : "";
    if (!sdp) {
      throw new Error("Missing answer SDP.");
    }
    if (
      peer.remoteDescription?.type === type &&
      peer.remoteDescription?.sdp === sdp
    ) {
      logCall("answer-duplicate-ignored");
      return;
    }

    await peer.setRemoteDescription(new RTCSessionDescriptionCtor({ type, sdp }));
    await flushPendingIceCandidates();
    setCallPhase("connecting");
  }, [ensurePeerConnection, flushPendingIceCandidates, logCall, setCallPhase]);

  const handleRemoteIceCandidate = useCallback(async (payload: SignalPayload) => {
    if (!RTCIceCandidateCtor) {
      return;
    }

    const candidateValue = typeof payload.candidate === "string" ? payload.candidate : "";
    if (!candidateValue) return;

    const candidate = new RTCIceCandidateCtor({
      candidate: candidateValue,
      sdpMid: typeof payload.sdpMid === "string" ? payload.sdpMid : undefined,
      sdpMLineIndex:
        typeof payload.sdpMLineIndex === "number" ? payload.sdpMLineIndex : undefined,
    });

    const peer = peerRef.current;
    if (!peer || !peer.remoteDescription) {
      logCall("ice-candidate-queued");
      pendingIceCandidatesRef.current.push(candidate);
      return;
    }

    try {
      logCall("ice-candidate-received");
      await peer.addIceCandidate(candidate);
    } catch {
      // Ignore malformed candidates.
    }
  }, [logCall]);

  const createAndSendOffer = useCallback(async () => {
    const peer = await ensurePeerConnection();
    const offer = await peer.createOffer({});
    logCall("offer-created");
    await peer.setLocalDescription(offer);
    await emitSignal("offer", {
      type: offer.type,
      sdp: offer.sdp,
    });
    logCall("offer-sent");
    setCallPhase("connecting");
  }, [emitSignal, ensurePeerConnection, logCall, setCallPhase]);

  const answerIncomingCall = useCallback(async () => {
    if (answeringRef.current || phaseRef.current !== "ringing") return;
    answeringRef.current = true;
    try {
      stopCallTones();
      setCallPhase("preparing");
      await ensureLocalStream();
      await emitSignal("accept");
      logCall("incoming-call-accepted");
    } catch (error: any) {
      teardown("failed", error?.message || "Could not answer call.");
    } finally {
      answeringRef.current = false;
    }
  }, [emitSignal, ensureLocalStream, logCall, setCallPhase, stopCallTones, teardown]);

  const declineIncomingCall = useCallback(async () => {
    stopCallTones();
    try {
      await emitSignal("reject");
    } catch {
      // Ignore signaling failures while rejecting.
    } finally {
      teardown("rejected");
    }
  }, [emitSignal, stopCallTones, teardown]);

  const endCall = useCallback(async () => {
    stopCallTones();
    try {
      const durationMs =
        phaseRef.current === "connected" && durationSeconds > 0
          ? durationSeconds * 1000
          : undefined;
      await emitSignal("end", durationMs ? { duration_ms: durationMs } : undefined);
    } catch {
      // Ignore signaling failures while ending locally.
    } finally {
      teardown("ended");
    }
  }, [durationSeconds, emitSignal, stopCallTones, teardown]);

  const replayLocalSessionState = useCallback(async () => {
    if (endedRef.current || isTerminalCallPhase(phaseRef.current)) {
      return;
    }

    const peer = peerRef.current;
    const localDescription = peer?.localDescription;

    if (direction === "incoming") {
      if (phaseRef.current === "ringing") {
        await emitSignal("ringing");
        return;
      }

      if (phaseRef.current === "preparing") {
        await emitSignal("accept");
        return;
      }

      if (
        phaseRef.current === "connecting" &&
        localDescription?.type === "answer" &&
        typeof localDescription.sdp === "string" &&
        localDescription.sdp
      ) {
        await emitSignal("answer", {
          type: localDescription.type,
          sdp: localDescription.sdp,
        });
      }
      return;
    }

    if (
      (phaseRef.current === "calling" || phaseRef.current === "ringing") &&
      !localDescription
    ) {
      await emitSignal("invite");
      return;
    }

    if (
      phaseRef.current === "connecting" &&
      localDescription?.type === "offer" &&
      typeof localDescription.sdp === "string" &&
      localDescription.sdp &&
      !peer?.remoteDescription
    ) {
      await emitSignal("offer", {
        type: localDescription.type,
        sdp: localDescription.sdp,
      });
      return;
    }

    if (phaseRef.current === "connected" && !connectedSignalSentRef.current) {
      connectedSignalSentRef.current = true;
      await emitSignal("connected");
    }
  }, [direction, emitSignal]);

  const handleSignalMessage = useCallback(async (data: any) => {
    if (data.type !== "call") return;
    if (String(data.call_id || "") !== callId) return;
    if (String(data.call_type || "") !== callType) return;

    const action = String(data.action || "").toLowerCase();
    const payload = (data.payload || {}) as SignalPayload;
    logCall("signal-received", { action });

    if (action === "ringing" && direction === "outgoing") {
      setCallPhase("ringing");
      return;
    }

    if (action === "accept" && direction === "outgoing") {
      if (phaseRef.current === "connecting" || phaseRef.current === "connected") {
        return;
      }
      stopCallTones();
      stopOutgoingTimeout();
      setCallPhase("preparing");
      try {
        await ensureLocalStream();
        await createAndSendOffer();
      } catch (error: any) {
        teardown("failed", error?.message || "Could not connect call.");
      }
      return;
    }

    if (action === "offer" && direction === "incoming") {
      stopCallTones();
      try {
        await handleRemoteOffer(payload);
      } catch (error: any) {
        teardown("failed", error?.message || "Invalid offer received.");
      }
      return;
    }

    if (action === "answer" && direction === "outgoing") {
      stopCallTones();
      try {
        await handleRemoteAnswer(payload);
      } catch (error: any) {
        teardown("failed", error?.message || "Invalid answer received.");
      }
      return;
    }

    if (action === "ice") {
      await handleRemoteIceCandidate(payload);
      return;
    }

    if (action === "connected") {
      stopCallTones();
      markConnected();
      return;
    }

    if (action === "reject" || action === "decline") {
      stopCallTones();
      teardown("rejected");
      return;
    }

    if (action === "timeout") {
      stopCallTones();
      teardown("failed", "Call timed out");
      return;
    }

    if (action === "fail") {
      stopCallTones();
      teardown("failed", "Call failed");
      return;
    }

    if (action === "end") {
      stopCallTones();
      teardown("ended");
    }
  }, [
    callId,
    callType,
    createAndSendOffer,
    direction,
    ensureLocalStream,
    handleRemoteAnswer,
    handleRemoteIceCandidate,
    handleRemoteOffer,
    logCall,
    markConnected,
    setCallPhase,
    stopCallTones,
    stopOutgoingTimeout,
    teardown,
  ]);

  useEffect(() => {
    let cancelled = false;

    if (remoteName && remotePhoto) {
      return undefined;
    }

    const hydrateParticipant = async () => {
      try {
        const response = await getMatches();
        const matches = normalizeMatchesResponse(response).results;
        const match = matches.find((item: { id: string }) => String(item.id) === String(matchId));
        const profile = match?.other_user_profile;
        if (!profile || cancelled) return;
        setResolvedRemoteName(profile.full_name || "Campus match");
        setResolvedRemotePhoto(profile.primary_photo || "");
        setResolvedRemoteVerified(!!profile.is_verified);
      } catch {
        // Ignore participant hydration failures.
      }
    };

    void hydrateParticipant();
    return () => {
      cancelled = true;
    };
  }, [matchId, remoteName, remotePhoto]);

  useEffect(() => {
    if (!accessToken || !matchId) return undefined;

    let disposed = false;
    socketManuallyClosedRef.current = false;
    connectSocketRef.current = () => {};
    clearReconnectTimer();
    clearReplaySignalTimer();
    signalingReconnectAttemptRef.current = 0;
    setSignalingStatus("connecting");
    setSignalingReconnectAttempt(0);

    const scheduleReconnect = () => {
      if (
        disposed ||
        reconnectTimerRef.current ||
        socketManuallyClosedRef.current ||
        endedRef.current ||
        isTerminalCallPhase(phaseRef.current)
      ) {
        return;
      }

      const nextAttempt = signalingReconnectAttemptRef.current + 1;
      if (nextAttempt > CALL_SIGNAL_RECONNECT_MAX_ATTEMPTS) {
        teardown("failed", "Call signal was lost. Please try again.");
        return;
      }

      const delay = Math.min(
        CALL_SIGNAL_RECONNECT_BASE_DELAY_MS * Math.pow(2, nextAttempt - 1),
        CALL_SIGNAL_RECONNECT_MAX_DELAY_MS
      );

      signalingReconnectAttemptRef.current = nextAttempt;
      setSignalingReconnectAttempt(nextAttempt);
      setSignalingStatus("reconnecting");
      logCall("socket-reconnect-scheduled", {
        attempt: nextAttempt,
        delay,
      });

      reconnectTimerRef.current = setTimeout(() => {
        reconnectTimerRef.current = null;
        connectSocket(nextAttempt);
      }, delay);
    };

    const connectSocket = (attempt = 0) => {
      if (
        disposed ||
        socketManuallyClosedRef.current ||
        endedRef.current ||
        isTerminalCallPhase(phaseRef.current)
      ) {
        return;
      }

      const existingSocket = wsRef.current;
      if (
        existingSocket &&
        (existingSocket.readyState === WebSocket.OPEN ||
          existingSocket.readyState === WebSocket.CONNECTING)
      ) {
        return;
      }

      setSignalingStatus(attempt > 0 ? "reconnecting" : "connecting");
      logCall(attempt > 0 ? "socket-reconnecting" : "socket-connecting", {
        attempt,
      });

      const socket = createAuthenticatedWebSocket(getChatWebSocketUrl(matchId), accessToken);
      wsRef.current = socket;

      socket.onopen = () => {
        if (disposed || wsRef.current !== socket) {
          return;
        }

        clearReconnectTimer();
        signalingReconnectAttemptRef.current = 0;
        setSignalingStatus("connected");
        setSignalingReconnectAttempt(0);
        logCall("socket-open", { reconnected: attempt > 0 });
        void flushLocalIceCandidates();

        if (attempt > 0 && !endedRef.current && !isTerminalCallPhase(phaseRef.current)) {
          clearReplaySignalTimer();
          replaySignalTimerRef.current = setTimeout(() => {
            replaySignalTimerRef.current = null;
            void replayLocalSessionState().catch((error) => {
              logCall("socket-replay-failed", {
                message: error instanceof Error ? error.message : String(error),
              });
            });
          }, CALL_SIGNAL_RESUME_DELAY_MS);
        }
      };

      socket.onerror = () => {
        if (disposed || wsRef.current !== socket) {
          return;
        }
        logCall("socket-error", { attempt });
      };

      socket.onmessage = (event) => {
        if (wsRef.current !== socket) {
          return;
        }

        if (typeof event.data !== "string") return;

        try {
          const data = JSON.parse(event.data);
          void handleSignalMessage(data);
        } catch {
          // Ignore malformed socket payloads.
        }
      };

      socket.onclose = () => {
        if (wsRef.current !== socket) {
          return;
        }

        wsRef.current = null;
        if (disposed) {
          return;
        }
        logCall("socket-closed", { attempt });
        scheduleReconnect();
      };
    };

    connectSocketRef.current = connectSocket;
    connectSocket();

    return () => {
      disposed = true;
      socketManuallyClosedRef.current = true;
      connectSocketRef.current = () => {};
      clearReconnectTimer();
      clearReplaySignalTimer();
      signalingReconnectAttemptRef.current = 0;
      setSignalingStatus("offline");
      setSignalingReconnectAttempt(0);

      const socket = wsRef.current;
      wsRef.current = null;
      if (
        socket &&
        (socket.readyState === WebSocket.OPEN ||
          socket.readyState === WebSocket.CONNECTING)
      ) {
        socket.close();
      }
      logCall("socket-closed");
    };
  }, [
    accessToken,
    clearReconnectTimer,
    clearReplaySignalTimer,
    handleSignalMessage,
    flushLocalIceCandidates,
    logCall,
    matchId,
    replayLocalSessionState,
    teardown,
  ]);

  useEffect(() => {
    endedRef.current = false;
    sessionAttemptRef.current = sessionAttempt;
    signalingReconnectAttemptRef.current = 0;
    setCallPhase(initialPhase, { attempt: sessionAttempt });
    setErrorMessage(null);
    setDurationSeconds(0);
    connectedSignalSentRef.current = false;
    setSignalingReconnectAttempt(0);

    if (direction === "incoming") {
      logCall("call-screen-mounted", { direction, callType, attempt: sessionAttempt });
      if (!autoAnswer) {
        startIncomingRingtone();
      } else {
        stopCallTones();
      }
      void emitSignal("ringing");

      if (autoAnswer) {
        void answerIncomingCall();
      }

      return undefined;
    }

    logCall("call-screen-mounted", { direction, callType, attempt: sessionAttempt });
    startOutgoingRingback();

    timeoutTimerRef.current = setTimeout(() => {
      stopCallTones();
      void emitSignal("timeout");
      teardown("failed", "Call timed out");
    }, OUTGOING_CALL_TIMEOUT_MS);

    void ensureLocalStream()
      .then(() => {
        setCallPhase("calling");
        logCall("invite-ready");
        return emitSignal("invite");
      })
      .catch((error: any) => {
        teardown("failed", error?.message || "Could not start call.");
      });

    return undefined;
  }, [
    answerIncomingCall,
    autoAnswer,
    callType,
    direction,
    emitSignal,
    ensureLocalStream,
    initialPhase,
    logCall,
    sessionAttempt,
    setCallPhase,
    startIncomingRingtone,
    startOutgoingRingback,
    stopCallTones,
    teardown,
  ]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      void endCall();
      return true;
    });

    return () => {
      subscription.remove();
    };
  }, [endCall]);

  useEffect(() => {
    if (phase !== "connected" && phase !== "connecting" && phase !== "preparing") {
      return undefined;
    }

    syncSpeakerState(speakerOn);
    return undefined;
  }, [phase, speakerOn, syncSpeakerState]);

  useEffect(() => {
    return () => {
      clearReconnectTimer();
      clearReplaySignalTimer();
      stopOutgoingTimeout();
      stopDurationTimer();
      stopAudioState();
      cleanupPeerConnection();
      cleanupMedia();
    };
  }, [
    cleanupMedia,
    cleanupPeerConnection,
    clearReconnectTimer,
    clearReplaySignalTimer,
    stopAudioState,
    stopDurationTimer,
    stopOutgoingTimeout,
  ]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;

    const nextMuted = !muted;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setMuted(nextMuted);

    try {
      InCallManager.setMicrophoneMute(nextMuted);
    } catch {
      // Ignore native mute errors.
    }
  }, [muted]);

  const toggleSpeaker = useCallback(() => {
    const next = !speakerOn;
    setSpeakerOn(next);
    syncSpeakerState(next);
  }, [speakerOn, syncSpeakerState]);

  const toggleVideo = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextEnabled = !videoEnabled;
    stream.getVideoTracks().forEach((track) => {
      track.enabled = nextEnabled;
    });
    setVideoEnabled(nextEnabled);
  }, [videoEnabled]);

  const switchCamera = useCallback(() => {
    const stream = localStreamRef.current;
    const [videoTrack] = stream?.getVideoTracks() || [];
    const switchCameraFn = (videoTrack as { _switchCamera?: () => void } | undefined)?._switchCamera;
    if (typeof switchCameraFn !== "function") return;
    switchCameraFn.call(videoTrack);
    setUsingFrontCamera((current) => !current);
  }, []);

  const retryCall = useCallback(() => {
    if (direction !== "outgoing") return;
    logCall("retry-requested");
    endedRef.current = false;
    clearReconnectTimer();
    clearReplaySignalTimer();
    signalingReconnectAttemptRef.current = 0;
    setSignalingReconnectAttempt(0);
    setSignalingStatus("connecting");
    socketManuallyClosedRef.current = false;
    stopOutgoingTimeout();
    stopDurationTimer();
    stopAudioState();
    cleanupPeerConnection();
    cleanupMedia();
    const socket = wsRef.current;
    if (
      !socket ||
      socket.readyState === WebSocket.CLOSING ||
      socket.readyState === WebSocket.CLOSED
    ) {
      connectSocketRef.current(0);
    }
    sessionAttemptRef.current += 1;
    setSessionAttempt((current) => current + 1);
  }, [
    clearReconnectTimer,
    clearReplaySignalTimer,
    cleanupMedia,
    cleanupPeerConnection,
    direction,
    logCall,
    stopAudioState,
    stopDurationTimer,
    stopOutgoingTimeout,
  ]);

  return {
    phase,
    uiState,
    uiModel,
    callLabel,
    errorMessage,
    signalingStatus,
    signalingReconnectAttempt,
    muted,
    speakerOn,
    videoEnabled,
    usingFrontCamera,
    localStream,
    remoteStream,
    remoteName: resolvedRemoteName,
    remotePhoto: resolvedRemotePhoto,
    remoteVerified: resolvedRemoteVerified,
    canAnswer: direction === "incoming" && phase === "ringing",
    answerIncomingCall,
    declineIncomingCall,
    endCall,
    retryCall,
    toggleMute,
    toggleSpeaker,
    toggleVideo,
    switchCamera,
  };
}
