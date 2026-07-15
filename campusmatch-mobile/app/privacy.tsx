import { MaterialIcons } from "@expo/vector-icons";
import { goBackOrFallback } from "@/src/navigation/go-back";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { THEME_BG } from "@/constants/palette";

const COLORS = {
  text: "#2D1A36",
  lightText: "#6E5E79",
  mutedText: "#8B7C95",
  divider: "rgba(45,26,54,0.08)",
  backButton: "rgba(255,255,255,0.68)",
};

const sections = [
  {
    title: "What We Collect",
    body:
      "We collect account details, profile content, campus affiliation, messages you send, media you upload, and the app activity needed to run discovery, matching, chat, stories, safety, and support.",
  },
  {
    title: "How We Use It",
    body:
      "We use your information to show your profile to eligible campus users, personalize your feed, power follows and matches, deliver chat and stories, and send notifications that matter to your account and activity.",
  },
  {
    title: "Who Can See Your Content",
    body:
      "Your profile, posts, and stories may be visible to other users based on campus context, follow relationships, match eligibility, and privacy settings. Messages remain limited to the relevant conversation participants.",
  },
  {
    title: "Safety and Retention",
    body:
      "We keep data for as long as needed to operate the service, investigate abuse, comply with legal obligations, and maintain account history unless deletion is requested where supported by the product.",
  },
];

export default function PrivacyScreen() {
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
          <Text style={styles.headerTitle}>Privacy Policy</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.introBlock}>
            <Text style={styles.pageTitle}>Privacy Policy</Text>
            <Text style={styles.lead}>
              CampusMatch is built around campus identity, social discovery, and
              relationship-driven interactions. This page gives a clear overview of
              how the app handles your information.
            </Text>
          </View>

          {sections.map((section, index) => (
            <View key={section.title} style={styles.section}>
              {index > 0 ? <View style={styles.sectionDivider} /> : null}
              <Text style={styles.sectionTitle}>{section.title}</Text>
              <Text style={styles.sectionBody}>{section.body}</Text>
            </View>
          ))}

          <View style={styles.footerNoteWrap}>
            <View style={styles.sectionDivider} />
            <Text style={styles.footerNote}>
              For release, replace this in-app summary with final reviewed legal
              copy and the correct support contact details before store submission.
            </Text>
          </View>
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
    fontSize: 14.5,
    lineHeight: 23,
  },
  footerNoteWrap: {
    paddingTop: 12,
    marginTop: 8,
  },
  footerNote: {
    color: COLORS.mutedText,
    fontSize: 12.5,
    lineHeight: 19,
  },
});
