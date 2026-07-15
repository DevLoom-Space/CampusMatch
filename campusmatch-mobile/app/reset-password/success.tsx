import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AuroraBackground } from "@/components/ui/aurora-background";
import { THEME_BG } from "@/constants/palette";

const APP_LOGO_SOURCE = require("@/assets/images/campusmatch-logo.png");

const COLORS = {
  primary: "#8D6AD9",
  white: "#FFFFFF",
  textStrong: "#29182F",
  textMuted: "#6B5F77",
  success: "#4FAF84",
};

export default function PasswordResetSuccessScreen() {
  const params = useLocalSearchParams<{ email?: string }>();
  const insets = useSafeAreaInsets();
  const email = typeof params.email === "string" ? params.email : "";

  return (
    <AuroraBackground variant="romantic">
      <View pointerEvents="none" style={styles.pageTintLayer}>
        <View style={styles.pageTintBase} />
        <View style={styles.pageTintOrbTop} />
        <View style={styles.pageTintOrbBottom} />
      </View>

      <KeyboardAvoidingView
        behavior={Platform.select({ ios: "padding", android: "height", default: undefined })}
        style={styles.container}
      >
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(20, insets.bottom + 10) },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.shell}>
            <View style={styles.logoBlock}>
              <View style={styles.logoBadge}>
                <Image source={APP_LOGO_SOURCE} style={styles.logo} resizeMode="cover" />
              </View>
              <Text style={styles.brandWordmark}>CampusMatch</Text>
            </View>

            <Text style={styles.title}>Password updated</Text>
            <Text style={styles.subtitle}>Your account is ready. Log in with your new password.</Text>

            <View style={styles.successPanel}>
              <View style={styles.successIconWrap}>
                <MaterialIcons name="check" size={30} color={COLORS.white} />
              </View>
              <Text style={styles.successTitle}>You are back in control</Text>
              <Text style={styles.successBody}>
                Your old password is no longer active. Your next login will use the new one.
              </Text>
            </View>

            <Pressable
              style={styles.primaryButton}
              onPress={() => {
                if (email) {
                  router.replace({
                    pathname: "/login",
                    params: { prefillEmail: email },
                  });
                  return;
                }
                router.replace("/login");
              }}
            >
              <View style={styles.primaryButtonInner}>
                <Text style={styles.buttonText}>Back to login</Text>
              </View>
            </Pressable>

            <Pressable
              style={({ pressed }) => [styles.backButton, pressed && styles.backButtonPressed]}
              onPress={() => router.replace("/forgot-password")}
            >
              <Text style={styles.backButtonText}>Reset another account</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </AuroraBackground>
  );
}

const styles = StyleSheet.create({
  pageTintLayer: {
    ...StyleSheet.absoluteFillObject,
  },
  pageTintBase: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(236,231,247,0.72)",
  },
  pageTintOrbTop: {
    position: "absolute",
    top: -120,
    right: -70,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: "rgba(154,123,222,0.18)",
  },
  pageTintOrbBottom: {
    position: "absolute",
    bottom: -130,
    left: -70,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: "rgba(118,188,224,0.14)",
  },
  container: {
    flex: 1,
    backgroundColor: THEME_BG,
  },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 26,
    backgroundColor: THEME_BG,
  },
  shell: {
    width: "100%",
    maxWidth: 366,
    alignSelf: "center",
    gap: 12,
  },
  logoBlock: {
    alignItems: "center",
    marginBottom: 18,
  },
  logoBadge: {
    width: 66,
    height: 66,
    borderRadius: 33,
    borderWidth: 1,
    borderColor: "rgba(141,106,217,0.22)",
    backgroundColor: "rgba(255,255,255,0.8)",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    shadowColor: "#8D6AD9",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 5,
  },
  logo: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  brandWordmark: {
    marginTop: 10,
    fontSize: 32,
    lineHeight: 36,
    color: "#2F1A3D",
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  title: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "700",
    color: COLORS.textStrong,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 13.5,
    lineHeight: 18,
    color: "rgba(41,24,47,0.74)",
    textAlign: "center",
    fontWeight: "600",
    marginBottom: 6,
  },
  successPanel: {
    borderRadius: 15,
    paddingHorizontal: 18,
    paddingVertical: 20,
    alignItems: "center",
    gap: 10,
    backgroundColor: "#FAFAFA",
    borderWidth: 1,
    borderColor: "#DBDBDB",
  },
  successIconWrap: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.success,
    shadowColor: "#8B6ADB",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
    elevation: 4,
  },
  successTitle: {
    fontSize: 20,
    lineHeight: 24,
    fontWeight: "700",
    color: COLORS.textStrong,
    textAlign: "center",
  },
  successBody: {
    fontSize: 14,
    lineHeight: 21,
    color: COLORS.textMuted,
    textAlign: "center",
  },
  primaryButton: {
    borderRadius: 16,
    backgroundColor: COLORS.primary,
    minHeight: 54,
    alignItems: "stretch",
    justifyContent: "center",
    overflow: "hidden",
    shadowColor: "#2F1A3D",
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
    marginTop: 4,
  },
  primaryButtonInner: {
    minHeight: 54,
    paddingVertical: 15,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },
  buttonText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  backButton: {
    alignSelf: "center",
    minWidth: 220,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: "center",
    minHeight: 32,
  },
  backButtonPressed: {
    backgroundColor: "rgba(141,106,217,0.12)",
  },
  backButtonText: {
    color: "rgba(108,71,255,0.72)",
    fontSize: 13,
    fontWeight: "600",
    letterSpacing: 0.1,
    textDecorationLine: "underline",
  },
});
