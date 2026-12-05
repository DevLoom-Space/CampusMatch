import React, { useEffect, useRef } from "react";
import {
  Animated,
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { SolidSurface } from "@/components/ui/solid-surface";
import { LinearGradient } from "expo-linear-gradient";
import { MaterialIcons } from "@expo/vector-icons";

import { VerifiedBadge } from "@/components/ui/verified-badge";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { THEME_BG } from "@/constants/palette";
import { useCallSession, type CallDirection } from "@/src/calls/use-call-session";
import type { CallType } from "@/src/api/chat";

let NativeRTCView: React.ComponentType<any> | null = null;

if (Platform.OS !== "web") {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    NativeRTCView = require("react-native-webrtc").RTCView as React.ComponentType<any>;
  } catch {
    NativeRTCView = null;
  }
}

function ControlButton({
  icon,
  label,
  active = false,
  danger = false,
  disabled = false,
  onPress,
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  label: string;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.controlButton,
        active && styles.controlButtonActive,
        danger && styles.controlButtonDanger,
        disabled && styles.controlButtonDisabled,
        pressed && styles.controlButtonPressed,
      ]}
    >
      <View
        style={[
          styles.controlIconWrap,
          active && styles.controlIconWrapActive,
          danger && styles.controlIconWrapDanger,
        ]}
      >
        <MaterialIcons
          name={icon}
          size={22}
          color={danger ? "#FFFFFF" : active ? "#3E1460" : "#FFFFFF"}
        />
      </View>
      <Text
        style={[
          styles.controlLabel,
          active && styles.controlLabelActive,
          disabled && styles.controlLabelDisabled,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export default function ChatCallScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    matchId: string;
    callType?: CallType;
    callId?: string;
    direction?: CallDirection;
    name?: string;
    photo?: string;
    verified?: string;
    autoAnswer?: string;
  }>();

  const matchId = String(params.matchId || "");
  const callId = String(params.callId || "");
  const callType: CallType = params.callType === "video" ? "video" : "voice";
  const direction: CallDirection =
    params.direction === "incoming" ? "incoming" : "outgoing";

  const session = useCallSession({
    matchId,
    callId,
    callType,
    direction,
    remoteName: typeof params.name === "string" ? params.name : undefined,
    remotePhoto: typeof params.photo === "string" ? params.photo : undefined,
    remoteVerified: String(params.verified || "") === "1",
    autoAnswer: String(params.autoAnswer || "") === "1",
    onExit: () => {
      if (router.canGoBack()) {
        router.back();
        return;
      }
      router.replace("/(tabs)/chat" as any);
    },
  });

  const remoteStreamUrl = session.remoteStream?.toURL();
  const localStreamUrl = session.localStream?.toURL();
  const showVideoCanvas = callType === "video" && !!remoteStreamUrl;
  const showLocalPreview =
    callType === "video" && !!localStreamUrl && session.videoEnabled;
  const avatarInitial = (session.remoteName || "C").charAt(0).toUpperCase();
  const ui = session.uiModel;
  const isFailureState = ui.state === "FAILED";
  const isRingingState = ui.state === "RINGING";
  const isReconnectingState = ui.state === "RECONNECTING";
  const isConnectedState = ui.state === "CONNECTED";
  const signalChipLabel =
    ui.state === "RECONNECTING"
      ? "Reconnecting..."
      : session.signalingStatus === "connected"
        ? "Connected"
        : session.signalingStatus === "offline"
          ? "Offline"
          : "Connecting...";
  const phaseBadgeLabel = ui.title;
  const liveMetaPrimaryLabel =
    callType === "video" ? "HD video channel" : "Crystal audio";
  const liveMetaSecondaryLabel = ui.state === "RECONNECTING"
    ? "Signal recovering"
    : session.signalingStatus === "connected"
      ? "Secure signal"
      : "Connection";
  const connectingPulse = useRef(new Animated.Value(0.5)).current;
  const statusTransition = useRef(new Animated.Value(1)).current;
  const avatarPulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(connectingPulse, {
          toValue: 1,
          duration: 800,
          useNativeDriver: true,
        }),
        Animated.timing(connectingPulse, {
          toValue: 0.5,
          duration: 800,
          useNativeDriver: true,
        }),
      ])
    );

    pulse.start();
    return () => {
      pulse.stop();
    };
  }, [connectingPulse]);

  useEffect(() => {
    statusTransition.setValue(0);
    Animated.timing(statusTransition, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [statusTransition, ui.state, ui.title, ui.subtitle]);

  useEffect(() => {
    if (!isRingingState) {
      avatarPulse.setValue(1);
      return;
    }

    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(avatarPulse, {
          toValue: 1.04,
          duration: 740,
          useNativeDriver: true,
        }),
        Animated.timing(avatarPulse, {
          toValue: 1,
          duration: 740,
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();

    return () => {
      pulse.stop();
    };
  }, [avatarPulse, isRingingState]);

  return (
    <AuroraBackground variant="calm">
      <View style={styles.container}>
        {!showVideoCanvas ? (
          <>
            <LinearGradient
              colors={["rgba(203,144,255,0.28)", "rgba(203,144,255,0.02)"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.backdropOrbPrimary}
              pointerEvents="none"
            />
            <LinearGradient
              colors={["rgba(244,95,122,0.2)", "rgba(244,95,122,0.02)"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.backdropOrbSecondary}
              pointerEvents="none"
            />
          </>
        ) : null}

        {showVideoCanvas && NativeRTCView ? (
          <NativeRTCView
            streamURL={remoteStreamUrl!}
            style={styles.remoteVideo}
            objectFit="cover"
          />
        ) : null}

        <LinearGradient
          colors={[
            "rgba(26,8,40,0.12)",
            "rgba(36,15,61,0.38)",
            "rgba(10,5,18,0.92)",
          ]}
          style={styles.overlayGradient}
          pointerEvents="none"
        />

        <SafeAreaView style={styles.safeArea}>
          <View style={styles.topBar} pointerEvents="box-none">
            <View style={styles.topBarRow}>
              <SolidSurface intensity={38} tint="light" style={styles.statusChip}>
                <MaterialIcons
                  name={callType === "video" ? "videocam" : "call"}
                  size={16}
                  color="#5C1D84"
                />
                <Text style={styles.statusChipText}>
                  {callType === "video" ? "Video call" : "Voice call"}
                </Text>
              </SolidSurface>

              <SolidSurface
                intensity={38}
                tint="light"
                style={[styles.statusChip, styles.statusChipSecondary]}
              >
                <View
                  style={[
                    styles.signalChipDot,
                    session.signalingStatus === "connected"
                      ? styles.signalChipDotReady
                      : session.signalingStatus === "reconnecting"
                        ? styles.signalChipDotWarning
                        : styles.signalChipDotPending,
                  ]}
                />
                <Text style={[styles.statusChipText, styles.statusChipTextSecondary]}>
                  {signalChipLabel}
                </Text>
              </SolidSurface>
            </View>
          </View>

          {showLocalPreview && NativeRTCView ? (
            <SolidSurface
              intensity={28}
              tint="light"
              style={styles.localPreviewFrame}
              pointerEvents="none"
            >
              <NativeRTCView
                streamURL={localStreamUrl!}
                style={styles.localPreview}
                objectFit="cover"
                mirror={session.usingFrontCamera}
              />
            </SolidSurface>
          ) : null}

          <View style={styles.content} pointerEvents="box-none">
            <View style={styles.heroSection} pointerEvents="box-none">
              {!showVideoCanvas ? (
                <Animated.View style={{ transform: [{ scale: avatarPulse }] }} pointerEvents="none">
                  <SolidSurface intensity={50} tint="light" style={styles.avatarShell} pointerEvents="none">
                    {session.remotePhoto ? (
                      <Image source={{ uri: session.remotePhoto }} style={styles.avatar} />
                    ) : (
                      <View style={[styles.avatar, styles.avatarFallback]}>
                        <Text style={styles.avatarInitial}>{avatarInitial}</Text>
                      </View>
                    )}
                  </SolidSurface>
                </Animated.View>
              ) : null}

              <View style={styles.identityBlock}>
                <View style={styles.identityRow}>
                  <Text style={styles.name}>{session.remoteName}</Text>
                  {session.remoteVerified ? (
                    <VerifiedBadge variant="campus" size={16} />
                  ) : null}
                </View>
                <Text style={styles.statusText}>{session.callLabel}</Text>

                <LinearGradient
                  colors={
                    isFailureState
                      ? ["rgba(255,121,146,0.24)", "rgba(226,69,106,0.18)"]
                      : isReconnectingState
                        ? ["rgba(255,214,102,0.24)", "rgba(255,184,77,0.18)"]
                        : ["rgba(196,144,255,0.24)", "rgba(140,92,246,0.18)"]
                  }
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.phaseBadge}
                >
                  <View
                    style={[
                      styles.phaseBadgeDot,
                      isFailureState
                        ? styles.phaseBadgeDotFailed
                        : isReconnectingState
                          ? styles.phaseBadgeDotWarning
                          : styles.phaseBadgeDotLive,
                    ]}
                  />
                  <Text style={styles.phaseBadgeText}>{phaseBadgeLabel}</Text>
                </LinearGradient>

                {isConnectedState && !isFailureState ? (
                  <View style={styles.liveMetaRow}>
                    <View style={styles.liveMetaPill}>
                      <MaterialIcons
                        name={callType === "video" ? "high-quality" : "graphic-eq"}
                        size={14}
                        color="#F8EAFE"
                      />
                      <Text style={styles.liveMetaText}>{liveMetaPrimaryLabel}</Text>
                    </View>
                    <View style={styles.liveMetaPill}>
                      <MaterialIcons
                        name="verified-user"
                        size={14}
                        color="#F8EAFE"
                      />
                      <Text style={styles.liveMetaText}>{liveMetaSecondaryLabel}</Text>
                    </View>
                  </View>
                ) : null}
              </View>

              {ui.showStatusCard ? (
                <Animated.View
                  style={[
                    styles.statusTransitionWrap,
                    {
                      opacity: statusTransition,
                      transform: [
                        {
                          scale: statusTransition.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0.98, 1],
                          }),
                        },
                      ],
                    },
                  ]}
                >
                  <SolidSurface
                    intensity={34}
                    tint="light"
                    style={styles.statusCardSlim}
                    pointerEvents="box-none"
                  >
                    <View style={styles.statusCardSlimRow}>
                      {ui.showSpinner ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <View
                          style={[
                            styles.statusPulse,
                            isFailureState ? styles.statusPulseFailed : styles.statusPulseActive,
                          ]}
                        />
                      )}

                      <View style={styles.statusTextBlock}>
                        <Text style={styles.statusCardTitle}>{ui.title}</Text>
                        <Text style={styles.statusCardBody}>{ui.subtitle}</Text>
                      </View>

                      {ui.showPulsingDots ? (
                        <View style={styles.dotsWrap}>
                          {[0, 1, 2].map((index) => (
                            <Animated.View
                              key={`dot-${index}`}
                              style={[
                                styles.connectingDot,
                                {
                                  opacity: connectingPulse.interpolate({
                                    inputRange: [0.5, 1],
                                    outputRange: [0.28 + index * 0.12, 0.75 + index * 0.08],
                                  }),
                                  transform: [
                                    {
                                      scale: connectingPulse.interpolate({
                                        inputRange: [0.5, 1],
                                        outputRange: [0.9, 1.08],
                                      }),
                                    },
                                  ],
                                },
                              ]}
                            />
                          ))}
                        </View>
                      ) : null}
                    </View>

                    {ui.showFailureActions ? (
                      <View style={styles.failureActionsRow}>
                        {direction === "outgoing" ? (
                          <Pressable
                            style={({ pressed }) => [
                              styles.failureActionButton,
                              styles.failureRetryButton,
                              pressed && styles.failureActionButtonPressed,
                            ]}
                            onPress={session.retryCall}
                          >
                            <MaterialIcons name="refresh" size={17} color="#5B1D80" />
                            <Text style={styles.failureRetryText}>Retry</Text>
                          </Pressable>
                        ) : null}

                        <Pressable
                          style={({ pressed }) => [
                            styles.failureActionButton,
                            styles.failureEndButton,
                            pressed && styles.failureActionButtonPressed,
                          ]}
                          onPress={() => {
                            void session.endCall();
                          }}
                        >
                          <MaterialIcons name="call-end" size={17} color="#FFFFFF" />
                          <Text style={styles.failureEndText}>End call</Text>
                        </Pressable>
                      </View>
                    ) : null}

                    {ui.showEndedAction ? (
                      <Pressable
                        style={({ pressed }) => [
                          styles.endedAction,
                          pressed && styles.failureActionButtonPressed,
                        ]}
                        onPress={session.retryCall}
                      >
                        <MaterialIcons name="phone" size={14} color="rgba(255,255,255,0.9)" />
                        <Text style={styles.endedActionText}>Call again</Text>
                      </Pressable>
                    ) : null}
                  </SolidSurface>
                </Animated.View>
              ) : null}
            </View>

            {session.canAnswer ? (
              <View style={styles.incomingActionsRow}>
                <ControlButton
                  icon="call-end"
                  label="Reject"
                  danger
                  onPress={() => {
                    void session.declineIncomingCall();
                  }}
                />
                <ControlButton
                  icon={callType === "video" ? "videocam" : "call"}
                  label="Answer"
                  active
                  onPress={() => {
                    void session.answerIncomingCall();
                  }}
                />
              </View>
            ) : !isFailureState ? (
              <View style={styles.controlsDockWrap} pointerEvents="box-none">
                <SolidSurface intensity={38} tint="light" style={styles.controlsDock}>
                  <View style={styles.controlsRow}>
                    <ControlButton
                      icon={session.muted ? "mic-off" : "mic-none"}
                      label={session.muted ? "Muted" : "Mute"}
                      active={session.muted}
                      disabled={ui.controlsDisabled}
                      onPress={session.toggleMute}
                    />
                    <ControlButton
                      icon={session.speakerOn ? "volume-up" : "hearing"}
                      label={session.speakerOn ? "Speaker" : "Earpiece"}
                      active={session.speakerOn}
                      disabled={ui.controlsDisabled}
                      onPress={session.toggleSpeaker}
                    />
                    {callType === "video" ? (
                      <ControlButton
                        icon={session.videoEnabled ? "videocam" : "videocam-off"}
                        label={session.videoEnabled ? "Camera" : "Video off"}
                        active={!session.videoEnabled}
                        disabled={ui.controlsDisabled}
                        onPress={session.toggleVideo}
                      />
                    ) : null}
                    {callType === "video" ? (
                      <ControlButton
                        icon="cameraswitch"
                        label="Flip"
                        disabled={ui.controlsDisabled}
                        onPress={session.switchCamera}
                      />
                    ) : null}
                    <ControlButton
                      icon="call-end"
                      label="End"
                      danger
                      onPress={() => {
                        void session.endCall();
                      }}
                    />
                  </View>
                </SolidSurface>
              </View>
            ) : (
              <View style={styles.controlsDockWrap} />
            )}
          </View>
        </SafeAreaView>
      </View>
    </AuroraBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#12071E",
  },
  safeArea: {
    flex: 1,
  },
  remoteVideo: {
    ...StyleSheet.absoluteFillObject,
  },
  overlayGradient: {
    ...StyleSheet.absoluteFillObject,
  },
  backdropOrbPrimary: {
    position: "absolute",
    top: 108,
    left: -24,
    width: 220,
    height: 220,
    borderRadius: 110,
  },
  backdropOrbSecondary: {
    position: "absolute",
    bottom: 150,
    right: -18,
    width: 210,
    height: 210,
    borderRadius: 105,
  },
  topBar: {
    paddingHorizontal: 18,
    paddingTop: 8,
    alignItems: "flex-start",
  },
  topBarRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    alignItems: "center",
  },
  statusChip: {
    borderRadius: 999,
    overflow: "hidden",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.55)",
    backgroundColor: "rgba(255,255,255,0.42)",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  statusChipSecondary: {
    backgroundColor: "rgba(255,255,255,0.34)",
  },
  statusChipText: {
    color: "#41135F",
    fontSize: 13,
    fontWeight: "800",
  },
  statusChipTextSecondary: {
    color: "#56207B",
  },
  signalChipDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  signalChipDotReady: {
    backgroundColor: "#34D399",
  },
  signalChipDotWarning: {
    backgroundColor: "#FBBF24",
  },
  signalChipDotPending: {
    backgroundColor: "#A78BFA",
  },
  localPreviewFrame: {
    position: "absolute",
    top: 92,
    right: 18,
    width: 122,
    height: 172,
    borderRadius: 24,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.45)",
    backgroundColor: "rgba(255,255,255,0.18)",
    shadowColor: "#C88BFF",
    shadowOpacity: 0.24,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  localPreview: {
    flex: 1,
  },
  content: {
    flex: 1,
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 22,
    paddingBottom: 28,
    paddingTop: 36,
    backgroundColor: THEME_BG,
  },
  heroSection: {
    width: "100%",
    alignItems: "center",
  },
  avatarShell: {
    width: 188,
    height: 188,
    borderRadius: 94,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.52)",
    backgroundColor: "rgba(255,255,255,0.22)",
    shadowColor: "#AA6BFF",
    shadowOpacity: 0.28,
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 14 },
    elevation: 12,
  },
  avatar: {
    width: "100%",
    height: "100%",
  },
  avatarFallback: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(126,49,189,0.82)",
  },
  avatarInitial: {
    color: "#FFFFFF",
    fontSize: 64,
    fontWeight: "800",
  },
  identityBlock: {
    alignItems: "center",
    marginTop: 24,
    width: "100%",
  },
  identityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  name: {
    color: "#FFFFFF",
    fontSize: 31,
    fontWeight: "800",
    textAlign: "center",
  },
  statusText: {
    marginTop: 10,
    color: "rgba(255,255,255,0.84)",
    fontSize: 16,
    fontWeight: "600",
    textAlign: "center",
  },
  phaseBadge: {
    marginTop: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.26)",
    overflow: "hidden",
  },
  phaseBadgeDot: {
    width: 9,
    height: 9,
    borderRadius: 999,
  },
  phaseBadgeDotLive: {
    backgroundColor: "#C78FFF",
  },
  phaseBadgeDotWarning: {
    backgroundColor: "#FBBF24",
  },
  phaseBadgeDotFailed: {
    backgroundColor: "#FF6B8D",
  },
  phaseBadgeText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },
  liveMetaRow: {
    marginTop: 14,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 10,
  },
  liveMetaPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "rgba(255,255,255,0.16)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  liveMetaText: {
    color: "#F8EAFE",
    fontSize: 12,
    fontWeight: "700",
  },
  statusCard: {
    width: "100%",
    marginTop: 22,
    borderRadius: 24,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.24)",
    backgroundColor: "rgba(255,255,255,0.1)",
    paddingHorizontal: 16,
    paddingVertical: 14,
    shadowColor: "#C77DFF",
    shadowOpacity: 0.1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  statusTransitionWrap: {
    width: "100%",
    alignItems: "center",
    marginTop: 20,
  },
  statusCardSlim: {
    width: "92%",
    borderRadius: 20,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    backgroundColor: "rgba(255,255,255,0.08)",
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  statusCardSlimRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  statusTextBlock: {
    flex: 1,
  },
  statusCardGlow: {
    ...StyleSheet.absoluteFillObject,
  },
  statusCardContent: {
    position: "relative",
  },
  statusCardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  connectingDot: {
    width: 7,
    height: 7,
    borderRadius: 999,
    backgroundColor: "#C78FFF",
    marginLeft: 2,
  },
  dotsWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  statusPulse: {
    width: 11,
    height: 11,
    borderRadius: 999,
  },
  statusPulseActive: {
    backgroundColor: "#A95CFF",
  },
  statusPulseFailed: {
    backgroundColor: "#FF6B8D",
  },
  statusCardTitle: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
  statusCardBody: {
    marginTop: 2,
    color: "rgba(255,255,255,0.82)",
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: "500",
  },
  statusMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 16,
  },
  statusMetaPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
  },
  statusMetaText: {
    color: "rgba(255,255,255,0.92)",
    fontSize: 11,
    fontWeight: "600",
  },
  reconnectMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 14,
  },
  reconnectMetaText: {
    color: "rgba(255,255,255,0.82)",
    fontSize: 12,
    fontWeight: "700",
  },
  failureActionsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
  },
  failureActionButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  failureRetryButton: {
    backgroundColor: "rgba(255,255,255,0.88)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.68)",
  },
  failureEndButton: {
    backgroundColor: "#E2456A",
    borderWidth: 1,
    borderColor: "rgba(226,69,106,0.88)",
  },
  failureActionButtonPressed: {
    opacity: 0.9,
    transform: [{ translateY: 1 }],
  },
  failureRetryText: {
    color: "#5B1D80",
    fontSize: 14,
    fontWeight: "800",
  },
  failureEndText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
  endedAction: {
    marginTop: 10,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
  },
  endedActionText: {
    color: "rgba(255,255,255,0.92)",
    fontSize: 12,
    fontWeight: "700",
  },
  incomingActionsRow: {
    width: "100%",
    flexDirection: "row",
    justifyContent: "space-evenly",
    paddingHorizontal: 10,
    marginBottom: 18,
  },
  controlsDockWrap: {
    width: "100%",
  },
  controlsDock: {
    borderRadius: 32,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.5)",
    backgroundColor: "rgba(255,255,255,0.22)",
    paddingHorizontal: 14,
    paddingVertical: 18,
  },
  controlsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 14,
  },
  controlButton: {
    width: 84,
    alignItems: "center",
    gap: 8,
  },
  controlButtonPressed: {
    opacity: 0.92,
    transform: [{ translateY: 1 }],
  },
  controlButtonDisabled: {
    opacity: 0.45,
  },
  controlButtonActive: {
    transform: [{ translateY: -1 }],
  },
  controlButtonDanger: {
    transform: [{ translateY: -1 }],
  },
  controlIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.16)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.45)",
  },
  controlIconWrapActive: {
    backgroundColor: "rgba(255,255,255,0.92)",
    borderColor: "rgba(255,255,255,0.85)",
  },
  controlIconWrapDanger: {
    backgroundColor: "#E2456A",
    borderColor: "rgba(226,69,106,0.88)",
  },
  controlLabel: {
    color: "rgba(255,255,255,0.82)",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
  controlLabelActive: {
    color: "#FFFFFF",
  },
  controlLabelDisabled: {
    color: "rgba(255,255,255,0.62)",
  },
});
