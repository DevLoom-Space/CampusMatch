import { Link } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { GlassCard } from "@/components/ui/glass-card";

export default function ModalScreen() {
  return (
    <AuroraBackground variant="calm">
      <View style={styles.container}>
        <GlassCard style={styles.sheet} intensity={45}>
          <View style={styles.handle} />
          <View style={styles.iconWrap}>
            <MaterialIcons name="auto-awesome" size={26} color="#D04D84" />
          </View>
          <Text style={styles.title}>Premium Glass Modal</Text>
          <Text style={styles.subtitle}>
            Floating sheet with soft blur and translucent layering.
          </Text>
          <Link href="/" dismissTo style={styles.link}>
            <Text style={styles.linkText}>Return Home</Text>
          </Link>
        </GlassCard>
      </View>
    </AuroraBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "flex-end",
    padding: 20,
    paddingBottom: 30,
  },
  sheet: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 22,
    borderRadius: 28,
  },
  handle: {
    alignSelf: "center",
    width: 42,
    height: 5,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.8)",
    marginBottom: 14,
  },
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "rgba(255,255,255,0.72)",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 12,
  },
  title: {
    textAlign: "center",
    fontSize: 22,
    fontWeight: "700",
    color: "#2A1830",
  },
  subtitle: {
    marginTop: 6,
    textAlign: "center",
    color: "#695D74",
    fontSize: 14,
    lineHeight: 20,
  },
  link: {
    marginTop: 16,
    alignSelf: "center",
    borderRadius: 999,
    backgroundColor: "rgba(208,77,132,0.16)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.62)",
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  linkText: {
    color: "#B02F67",
    fontWeight: "700",
  },
});
