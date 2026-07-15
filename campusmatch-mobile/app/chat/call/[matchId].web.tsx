import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";

export default function WebCallUnavailableScreen() {
  const router = useRouter();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Calls are mobile only</Text>
      <Text style={styles.body}>
        Voice and video calls require native modules and are available in the iOS/Android app.
      </Text>
      <Pressable
        onPress={() => {
          if (router.canGoBack()) {
            router.back();
            return;
          }
          router.replace("/(tabs)/chat" as any);
        }}
        style={styles.button}
      >
        <Text style={styles.buttonText}>Back to chat</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#12071E",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  title: {
    color: "#FFFFFF",
    fontSize: 28,
    fontWeight: "800",
    textAlign: "center",
  },
  body: {
    marginTop: 12,
    color: "rgba(255,255,255,0.84)",
    fontSize: 16,
    lineHeight: 24,
    textAlign: "center",
    maxWidth: 460,
  },
  button: {
    marginTop: 24,
    backgroundColor: "#FFFFFF",
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  buttonText: {
    color: "#2D1142",
    fontSize: 15,
    fontWeight: "700",
  },
});
