import { MaterialIcons } from "@expo/vector-icons";
import { goBackOrFallback } from "@/src/navigation/go-back";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { THEME_BG } from "@/constants/palette";

const COLORS = {
  text: "#2D1A36",
  lightText: "#6E5E79",
  divider: "rgba(45,26,54,0.08)",
  backButton: "rgba(255,255,255,0.68)",
};

const sections = [
  {
    title: "Eligibility",
    body:
      "You must provide accurate account information and use the app only if you are eligible under applicable law and community requirements.",
  },
  {
    title: "Acceptable Use",
    body:
      "Do not harass, impersonate, exploit, spam, or post illegal or abusive content. We may restrict accounts, content, follows, matches, or messages that violate platform rules.",
  },
  {
    title: "User Content",
    body:
      "You keep ownership of your content, but you give CampusMatch permission to host, process, and display it inside the service so feeds, stories, chats, and discovery can function.",
  },
  {
    title: "Payments and Premium",
    body:
      "Premium features, boosts, and unlocks may be governed by additional purchase terms. Access can change if subscriptions expire, payment validation fails, or refund rules apply.",
  },
];

export default function TermsScreen() {
  const insets = useSafeAreaInsets();
  return (
    <AuroraBackground variant="romantic">
      <View style={styles.container}>
        <View style={[styles.header, { paddingTop: Math.max(insets.top + 8, 18) }]}>
          <Pressable
            style={styles.backButton}
            onPress={() =>
              goBackOrFallback({
                signedInFallback: "/(tabs)/profile",
                signedOutFallback: "/login",
              })
            }
            hitSlop={{ top: 14, right: 14, bottom: 14, left: 14 }}
          >
            <MaterialIcons name="arrow-back" size={20} color={COLORS.text} />
          </Pressable>
          <Text style={styles.headerTitle}>Terms of Service</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.introBlock}>
            <Text style={styles.pageTitle}>Terms of Service</Text>
            <Text style={styles.lead}>
              These terms summarize the basic rules for using CampusMatch. Final store submission should use reviewed legal text aligned with your business entity and jurisdiction.
            </Text>
          </View>

          {sections.map((section, index) => (
            <View key={section.title} style={styles.section}>
              {index > 0 ? <View style={styles.sectionDivider} /> : null}
              <Text style={styles.sectionTitle}>{section.title}</Text>
              <Text style={styles.sectionBody}>{section.body}</Text>
            </View>
          ))}
        </ScrollView>
      </View>
    </AuroraBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME_BG,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingBottom: 10,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.backButton,
  },
  headerTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "700",
  },
  headerSpacer: {
    width: 36,
    height: 36,
  },
  content: {
    paddingHorizontal: 22,
    paddingTop: 8,
    paddingBottom: 34,
    backgroundColor: THEME_BG,
  },
  introBlock: {
    marginBottom: 18,
  },
  pageTitle: {
    color: COLORS.text,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "800",
    marginBottom: 10,
  },
  lead: {
    color: COLORS.lightText,
    fontSize: 15,
    lineHeight: 24,
  },
  section: {
    paddingTop: 18,
    paddingBottom: 6,
  },
  sectionDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.divider,
    marginBottom: 18,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "700",
    marginBottom: 8,
  },
  sectionBody: {
    color: COLORS.lightText,
    fontSize: 15,
    lineHeight: 22,
  },
});