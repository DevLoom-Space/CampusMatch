import { scheduleProfileNudge ,
  createProfilePhoto,
  getProfile,
  isProfileSetupComplete,
  updateProfile,
  uploadProfileMedia,
} from "../src/api/profile";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  Animated,
  Dimensions,
  View,
} from "react-native";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import * as ImagePicker from "expo-image-picker";
import { MaterialIcons } from "@expo/vector-icons";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { THEME_BG } from "@/constants/palette";
import { ProfilePhotoEditorModal } from "@/components/profile-editor/profile-photo-editor-modal";



const YEAR_OPTIONS = ["Year 1", "Year 2", "Year 3", "Year 4", "Year 5", "Postgrad"];

const COLORS = {
  primary: "#8D6AD9",
  secondary: "#6E5A88",
  white: "#FFFFFF",
  textStrong: "#29182F",
  textMuted: "#6B5F77",
  error: "#F45F7A",
  outline: "rgba(41,24,47,0.08)",
  surface: "rgba(255,255,255,0.96)",
};

function ageToDob(age: number) {
  const now = new Date();
  const year = now.getFullYear() - age;
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function ProfileSetupScreen() {
  const [loading, setLoading] = useState(false);
  const [prefilling, setPrefilling] = useState(true);
  // Wizard step state (1..3)
  const [step, setStep] = useState<number>(1);

  const { width } = Dimensions.get("window");

  // Draft object to persist across steps (start empty, sync below)
  const [, setProfileDraft] = useState(() => ({
    fullName: "",
    age: "",
    gender: "",
    year: "",
    course: "",
    interests: "",
    heightCm: "",
    hobbies: "",
    profilePhotoUrl: "",
  }));

  const scrollRef = useRef<ScrollView>(null);
  const fullNameRef = useRef<TextInput>(null);
  const ageRef = useRef<TextInput>(null);
  const courseRef = useRef<TextInput>(null);
  const interestsRef = useRef<TextInput>(null);
  const heightRef = useRef<TextInput>(null);
  const hobbiesRef = useRef<TextInput>(null);
  const [focusedField, setFocusedField] = useState<
    "fullName" | "age" | "course" | "interests" | "height" | "hobbies" | null
  >(null);

  const [fullName, setFullName] = useState("");
  const [age, setAge] = useState("");
  const [gender, setGender] = useState<"male" | "female" | "">("");
  const [year, setYear] = useState("");
  const [course, setCourse] = useState("");
  const [interests, setInterests] = useState("");
  const [heightCm, setHeightCm] = useState("");
  const [hobbies, setHobbies] = useState("");
  const [profilePhotoUrl, setProfilePhotoUrl] = useState("");
  const [pendingPhotoUri, setPendingPhotoUri] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [editorImageUri, setEditorImageUri] = useState<string | null>(null);
  const [showPhotoEditor, setShowPhotoEditor] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);

  // Keep a draft object so values persist when navigating steps
  useEffect(() => setProfileDraft(d => ({ ...d, fullName })), [fullName]);
  useEffect(() => setProfileDraft(d => ({ ...d, age })), [age]);
  useEffect(() => setProfileDraft(d => ({ ...d, gender })), [gender]);
  // campus field removed; no sync needed
  useEffect(() => setProfileDraft(d => ({ ...d, year })), [year]);
  useEffect(() => setProfileDraft(d => ({ ...d, course })), [course]);
  useEffect(() => setProfileDraft(d => ({ ...d, interests })), [interests]);
  useEffect(() => setProfileDraft(d => ({ ...d, heightCm })), [heightCm]);
  useEffect(() => setProfileDraft(d => ({ ...d, hobbies })), [hobbies]);
  useEffect(() => setProfileDraft(d => ({ ...d, profilePhotoUrl })), [profilePhotoUrl]);

  // Animation value for horizontal slide transition
  const slideAnim = useRef(new Animated.Value(0)).current; // 0..2 representing step-1
  useEffect(() => {
    Animated.spring(slideAnim, {
      toValue: step - 1,
      useNativeDriver: true,
      speed: 18,
      bounciness: 6,
    }).start();
  }, [slideAnim, step]);

  // animated progress (0..1) for top progress bar — use native driver disabled for width animation
  const progress = useRef(new Animated.Value(step / 3)).current;
  useEffect(() => {
    Animated.timing(progress, {
      toValue: step / 3,
      duration: 420,
      easing: undefined,
      useNativeDriver: false,
    }).start();
  }, [progress, step]);

  // segmented control animation (gender) — translateX uses native driver
  const [segWidth, setSegWidth] = useState(0);
  const segAnim = useRef(new Animated.Value(gender === "female" ? 0 : 1)).current;
  useEffect(() => {
    const idx = gender === "female" ? 0 : 1;
    Animated.spring(segAnim, { toValue: idx, useNativeDriver: true, speed: 20, bounciness: 8 }).start();
  }, [gender, segAnim]);

  useEffect(() => {
    const load = async () => {
      try {
        const profile = await getProfile();

        if (isProfileSetupComplete(profile)) {
          router.replace("/(tabs)/home");
          return;
        }

        setFullName(profile.full_name || "");
        const normalizedGender = (profile.gender || "").toLowerCase();
        setGender(normalizedGender === "male" || normalizedGender === "female" ? normalizedGender : "");
        setYear(profile.year_of_study || "");
        setCourse(profile.major || "");
        setInterests(profile.interests || "");
        setHobbies(profile.hobbies || "");
        setHeightCm(profile.height_cm ? String(profile.height_cm) : "");
        setProfilePhotoUrl(
          profile.photos?.[0]?.image_url || profile.avatar_image_url || ""
        );

        if (profile.date_of_birth) {
          const dob = new Date(profile.date_of_birth);
          const now = new Date();
          const computed = now.getFullYear() - dob.getFullYear();
          if (computed > 0) setAge(String(computed));
        }
      } catch {
        router.replace("/login");
      } finally {
        setPrefilling(false);
      }
    };

    load();
  }, []);

  const canSubmit = useMemo(() => {
    return Boolean(
      fullName.trim() &&
        age.trim() &&
        gender.trim() &&
        year.trim() &&
        course.trim() &&
        interests.trim() &&
        heightCm.trim() &&
        hobbies.trim() &&
        profilePhotoUrl.trim()
    );
  }, [fullName, age, gender, year, course, interests, heightCm, hobbies, profilePhotoUrl]);

  const scrollToField = useCallback((field: "photo" | "fullName" | "age" | "gender" | "year" | "course" | "interests" | "height" | "hobbies") => {
    const offsetMap: Record<typeof field, number> = {
      photo: 0,
      fullName: 120,
      age: 170,
      gender: 220,
      year: 300,
      course: 390,
      interests: 470,
      height: 540,
      hobbies: 620,
    };

    scrollRef.current?.scrollTo({ y: offsetMap[field], animated: true });
  }, []);

  const focusNext = useCallback((nextRef: React.RefObject<TextInput | null>) => {
    nextRef.current?.focus();
  }, []);

  const handlePickProfilePhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Permission needed", "Allow photo access to upload your profile image.");
      return;
    }

    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: false,
      quality: 0.9,
    });

    if (picked.canceled || !picked.assets?.length) {
      return;
    }

    const localUri = picked.assets[0].uri;
    setPendingPhotoUri(localUri);
    setEditorImageUri(localUri);
    setShowPhotoEditor(true);
  };

  const handleSaveProfilePhoto = async (localUri: string) => {
    try {
      setUploadingPhoto(true);
      const uploaded = await uploadProfileMedia({
        uri: localUri,
        name: `setup-profile-${Date.now()}.jpg`,
        type: "image/jpeg",
      });

      await createProfilePhoto({ image_url: uploaded.url, is_primary: true });
      await updateProfile({ avatar_image_url: uploaded.url });
      setProfilePhotoUrl(uploaded.url);
      setPendingPhotoUri(localUri);
      setShowPhotoEditor(false);
      setEditorImageUri(null);
    } catch (error: any) {
      const backend = error?.response?.data;
      const message = backend?.detail || backend?.error || "Could not upload your photo.";
      Alert.alert("Upload failed", String(message));
      setPendingPhotoUri(null);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSave = useCallback(async () => {
    const ageNum = Number(age);
    const heightNum = Number(heightCm);

    if (!Number.isFinite(ageNum) || ageNum < 18 || ageNum > 80) {
      Alert.alert("Invalid age", "Enter a valid age between 18 and 80.");
      scrollToField("age");
      ageRef.current?.focus();
      return;
    }

    if (!Number.isFinite(heightNum) || heightNum < 120 || heightNum > 230) {
      Alert.alert("Invalid height", "Enter height in cm between 120 and 230.");
      scrollToField("height");
      heightRef.current?.focus();
      return;
    }

    if (!profilePhotoUrl.trim()) {
      Alert.alert("Add a profile photo", "Add a profile photo to continue.");
      scrollToField("photo");
      return;
    }

    if (!gender.trim()) {
      Alert.alert("Select gender", "Choose your gender to continue.");
      scrollToField("gender");
      return;
    }

    try {
      setLoading(true);
      await updateProfile({
        full_name: fullName.trim(),
        date_of_birth: ageToDob(ageNum),
        gender: gender.trim().toLowerCase() as "male" | "female",
        year_of_study: year.trim(),
        major: course.trim(),
        interests: interests.trim(),
        height_cm: heightNum,
        hobbies: hobbies.trim(),
      });
      setShowSuccessModal(true);
    } catch (error: any) {
      const backend = error?.response?.data;
      const message =
        backend?.detail ||
        backend?.non_field_errors?.[0] ||
        "Could not save profile details.";
      Alert.alert("Setup failed", String(message));
    } finally {
      setLoading(false);
    }
  }, [age, course, fullName, gender, heightCm, hobbies, interests, profilePhotoUrl, scrollToField, year]);

  const handleContinueAfterSetup = useCallback(() => {
    setShowSuccessModal(false);
    router.replace("/(tabs)/home");
  }, []);

  const handleSubmitPress = useCallback(() => {
    if (!fullName.trim()) {
      scrollToField("fullName");
      fullNameRef.current?.focus();
      return;
    }
    if (!age.trim()) {
      scrollToField("age");
      ageRef.current?.focus();
      return;
    }
    if (!gender.trim()) {
      scrollToField("gender");
      return;
    }
    if (!year.trim()) {
      scrollToField("year");
      return;
    }
    if (!course.trim()) {
      scrollToField("course");
      courseRef.current?.focus();
      return;
    }
    if (!interests.trim()) {
      scrollToField("interests");
      interestsRef.current?.focus();
      return;
    }
    if (!heightCm.trim()) {
      scrollToField("height");
      heightRef.current?.focus();
      return;
    }
    if (!hobbies.trim()) {
      scrollToField("hobbies");
      hobbiesRef.current?.focus();
      return;
    }
    if (!profilePhotoUrl.trim()) {
      scrollToField("photo");
      return;
    }

    void handleSave();
  }, [age, course, fullName, gender, handleSave, heightCm, hobbies, interests, profilePhotoUrl, scrollToField, year]);

  if (prefilling) {
    return (
      <AuroraBackground variant="romantic">
        <View style={styles.loadingWrap}>
          <Text style={styles.title}>Preparing your profile...</Text>
        </View>
      </AuroraBackground>
    );
  }

  return (
    <AuroraBackground variant="romantic">
      <View pointerEvents="none" style={styles.backgroundOrnaments}>
        <LinearGradient
          colors={["rgba(111,123,255,0.3)", "rgba(255,255,255,0)"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.orb, styles.orbTop]}
        />
        <LinearGradient
          colors={["rgba(54,198,189,0.24)", "rgba(54,198,189,0)"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.orb, styles.orbBottom]}
        />
      </View>
      <>
        <KeyboardAvoidingView
          style={styles.container}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View style={styles.progressBarOuter} pointerEvents="none">
            <Animated.View
              style={[
                styles.progressBar,
                {
                  width: progress.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }),
                },
              ]}
            />
          </View>
          <ScrollView
            ref={scrollRef}
            style={styles.container}
            contentContainerStyle={[styles.content, styles.contentGrow]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.headerBlock}>
              <View style={styles.sectionHeaderRow}>
                {step > 1 ? (
                  <Pressable onPress={() => setStep(s => Math.max(1, s - 1))} style={styles.backButton}>
                    <MaterialIcons name="arrow-back" size={20} color={COLORS.textStrong} />
                  </Pressable>
                ) : (
                  <View style={styles.backSpacer} />
                )}
                <View style={styles.headerTitleWrap}>
                  <Text style={styles.title}>{step === 1 ? "Create your profile" : step === 2 ? "Education" : "About you"}</Text>
                  <Text style={styles.stepIndicator}>Step {step} of 3</Text>
                  <Text style={styles.subtitle}>A few details to help CampusMatch feel personal.</Text>
                </View>
                {step === 3 ? (
                  <Pressable
                    style={styles.skipButton}
                    onPress={async () => {
                      try {
                        await scheduleProfileNudge();
                        Alert.alert("Reminder scheduled", "We'll nudge you in 24 hours to finish your profile.");
                      } catch (err) {
                        console.warn("Failed scheduling nudge", err);
                      }
                    }}
                  >
                    <Text style={styles.skipText}>Skip</Text>
                  </Pressable>
                ) : (
                  <View style={styles.backSpacer} />
                )}
              </View>
            </View>

            {/* Wizard Animated Container */}
            <View style={styles.wizardViewport}>
              <Animated.View
                style={[
                  styles.wizardInner,
                  {
                    transform: [
                      {
                        translateX: slideAnim.interpolate({
                          inputRange: [0, 1, 2],
                          outputRange: [0, -width, -width * 2],
                        }),
                      },
                    ],
                  },
                ]}
              >
                {/* Step 1: Identity */}
                <View style={styles.stepPane}>
                  <View style={styles.section}>
                    <View style={styles.sectionHeader}>
                      <View>
                        <Text style={styles.sectionTitle}>Profile photo</Text>
                        <Text style={styles.sectionSubtitle}>Add your first photo to continue.</Text>
                      </View>
                    </View>

                    <Pressable
                      style={styles.photoPreviewWrap}
                      onPress={handlePickProfilePhoto}
                      disabled={uploadingPhoto}
                    >
                      <View style={styles.photoPreviewRing}>
                        {pendingPhotoUri || profilePhotoUrl ? (
                          <Image
                            source={{ uri: pendingPhotoUri || profilePhotoUrl }}
                            style={styles.photoPreview}
                          />
                        ) : (
                          <View style={styles.photoPlaceholder}>
                            <View style={styles.photoIconWrap}>
                              <MaterialIcons name="add-a-photo" size={24} color={COLORS.primary} />
                            </View>
                            <Text style={styles.photoPlaceholderTitle}>Add photo</Text>
                          </View>
                        )}
                        {uploadingPhoto ? (
                          <View style={styles.photoLoadingOverlay}>
                            <ActivityIndicator size="small" color="#FFFFFF" />
                          </View>
                        ) : null}
                      </View>
                    </Pressable>

                    <Pressable
                      style={[styles.photoButton, uploadingPhoto && styles.photoButtonDisabled]}
                      onPress={handlePickProfilePhoto}
                      disabled={uploadingPhoto}
                    >
                      <Text style={styles.photoButtonText}>
                        {profilePhotoUrl ? "Change photo" : "Choose photo"}
                      </Text>
                    </Pressable>

                    <Text style={styles.coverNote}>You can update this later from your profile.</Text>
                  </View>

                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Basic info</Text>
                    <Text style={styles.sectionSubtitle}>Your name and age</Text>

                    <TextInput
                      ref={fullNameRef}
                      style={[
                        styles.input,
                        focusedField === "fullName" && styles.inputFocused,
                      ]}
                      placeholder="Full name"
                      placeholderTextColor={COLORS.textMuted}
                      value={fullName}
                      onChangeText={setFullName}
                      onFocus={() => setFocusedField("fullName")}
                      onBlur={() => setFocusedField(null)}
                      returnKeyType="next"
                      blurOnSubmit={false}
                      onSubmitEditing={() => focusNext(ageRef)}
                    />

                    <Text style={styles.inlineFieldLabel}>Age</Text>
                    <TextInput
                      ref={ageRef}
                      style={[styles.input, focusedField === "age" && styles.inputFocused]}
                      placeholder="Enter age (18-80)"
                      placeholderTextColor={COLORS.textMuted}
                      keyboardType="number-pad"
                      value={age}
                      onChangeText={(value) => {
                        const numeric = value.replace(/[^0-9]/g, "").slice(0, 2);
                        setAge(numeric);
                      }}
                      onFocus={() => setFocusedField("age")}
                      onBlur={() => setFocusedField(null)}
                      returnKeyType="next"
                      blurOnSubmit={false}
                      onSubmitEditing={() => focusNext(courseRef)}
                    />

                    <View style={styles.segmentBlock}>
                      <Text style={styles.segmentLabel}>Gender</Text>
                      <View
                        style={styles.segmentedContainer}
                        onLayout={(e) => setSegWidth(e.nativeEvent.layout.width)}
                      >
                        {/* sliding indicator */}
                        {segWidth > 0 ? (
                          <Animated.View
                            style={[
                              styles.segmentIndicator,
                              {
                                width: segWidth / 2,
                                transform: [
                                  {
                                    translateX: segAnim.interpolate({
                                      inputRange: [0, 1],
                                      outputRange: [0, segWidth / 2],
                                    }),
                                  },
                                ],
                              },
                            ]}
                          />
                        ) : null}

                        <Pressable
                          style={[styles.segmentOption, styles.segmentOptionLeft]}
                          onPress={() => setGender("female")}
                        >
                          <Text style={[styles.segmentOptionText, gender === "female" && styles.segmentOptionTextActive]}>Female</Text>
                        </Pressable>

                        <Pressable
                          style={[styles.segmentOption, styles.segmentOptionRight]}
                          onPress={() => setGender("male")}
                        >
                          <Text style={[styles.segmentOptionText, gender === "male" && styles.segmentOptionTextActive]}>Male</Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>
                </View>

                {/* Step 2: Academic */}
                <View style={styles.stepPane}>
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Education</Text>
                    <Text style={styles.sectionSubtitle}>Where you study and your year</Text>

                    <View style={styles.segmentBlock}>
                      <Text style={styles.segmentLabel}>Year of study</Text>
                      <View style={styles.yearWrap}>
                        {YEAR_OPTIONS.map((option) => (
                          <Pressable
                            key={option}
                            style={[styles.yearChip, year === option && styles.yearChipActive]}
                            onPress={() => setYear(option)}
                          >
                            <Text
                              style={[styles.yearChipText, year === option && styles.yearChipTextActive]}
                            >
                              {option}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>

                    <TextInput
                      ref={courseRef}
                      style={[
                        styles.input,
                        focusedField === "course" && styles.inputFocused,
                      ]}
                      placeholder="Course / major"
                      placeholderTextColor={COLORS.textMuted}
                      value={course}
                      onChangeText={setCourse}
                      onFocus={() => setFocusedField("course")}
                      onBlur={() => setFocusedField(null)}
                      returnKeyType="next"
                      blurOnSubmit={false}
                      onSubmitEditing={() => focusNext(interestsRef)}
                    />
                  </View>
                </View>

                {/* Step 3: Personality */}
                <View style={styles.stepPane}>
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>About you</Text>
                    <Text style={styles.sectionSubtitle}>Tell us more about yourself</Text>

                    <TextInput
                      ref={interestsRef}
                      style={[
                        styles.input,
                        focusedField === "interests" && styles.inputFocused,
                      ]}
                      placeholder="Interests (e.g. tech, travel, fitness)"
                      placeholderTextColor={COLORS.textMuted}
                      value={interests}
                      onChangeText={setInterests}
                      onFocus={() => setFocusedField("interests")}
                      onBlur={() => setFocusedField(null)}
                      returnKeyType="next"
                      blurOnSubmit={false}
                      onSubmitEditing={() => focusNext(heightRef)}
                    />

                    <TextInput
                      ref={heightRef}
                      style={[
                        styles.input,
                        focusedField === "height" && styles.inputFocused,
                      ]}
                      placeholder="Height (cm)"
                      placeholderTextColor={COLORS.textMuted}
                      keyboardType="number-pad"
                      value={heightCm}
                      onChangeText={setHeightCm}
                      onFocus={() => setFocusedField("height")}
                      onBlur={() => setFocusedField(null)}
                      returnKeyType="next"
                      blurOnSubmit={false}
                      onSubmitEditing={() => focusNext(hobbiesRef)}
                    />

                    <TextInput
                      ref={hobbiesRef}
                      style={[
                        styles.input,
                        styles.textArea,
                        focusedField === "hobbies" && styles.inputFocused,
                      ]}
                      placeholder="Hobbies"
                      placeholderTextColor={COLORS.textMuted}
                      multiline
                      value={hobbies}
                      onChangeText={setHobbies}
                      onFocus={() => setFocusedField("hobbies")}
                      onBlur={() => setFocusedField(null)}
                      returnKeyType="done"
                    />
                  </View>
                </View>

              </Animated.View>
            </View>

          </ScrollView>

            <View style={styles.bottomActions}>
              <Pressable
                style={[styles.buttonOuter, (loading || (step === 3 && !canSubmit)) && styles.buttonDisabled]}
                onPress={() => {
                  if (loading) return;
                  if (step < 3) {
                    setStep(s => s + 1);
                  } else {
                    handleSubmitPress();
                  }
                }}
                disabled={loading || (step === 3 && !canSubmit)}
              >
                <LinearGradient
                  colors={["#A89BD6", "#8D6AD9", "#7A5EBF"]}
                  start={{ x: 0, y: 0.2 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.button}
                >
                  <Text style={styles.buttonText}>{loading ? "Saving..." : step < 3 ? "Next" : "Save and continue"}</Text>
                </LinearGradient>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.loginLink,
                  pressed ? styles.loginLinkPressed : null,
                ]}
                onPress={() => router.replace("/login")}
              >
                <Text style={styles.loginLinkText}>Go to login</Text>
              </Pressable>
            </View>
        </KeyboardAvoidingView>

        <ProfilePhotoEditorModal
          visible={showPhotoEditor}
          imageUri={editorImageUri}
          title="Shape your profile photo"
          onCancel={() => {
            if (uploadingPhoto) return;
            setShowPhotoEditor(false);
            setEditorImageUri(null);
            setPendingPhotoUri(null);
          }}
          onSave={handleSaveProfilePhoto}
        />

        <Modal
          visible={showSuccessModal}
          transparent
          animationType="fade"
          onRequestClose={handleContinueAfterSetup}
        >
          <View style={styles.successModalRoot}>
            <Pressable style={styles.successBackdrop} onPress={handleContinueAfterSetup} />
            <View style={styles.successCard}>
              <View style={styles.successIconWrap}>
                <MaterialIcons name="task-alt" size={20} color="#FFFFFF" />
              </View>
              <Text style={styles.successTitle}>Profile ready</Text>
              <Text style={styles.successSubtitle}>Your campus dating profile is set.</Text>
              <Pressable style={styles.successCtaOuter} onPress={handleContinueAfterSetup}>
                <LinearGradient
                  colors={["#6F7BFF", "#36C6BD"]}
                  start={{ x: 0, y: 0.2 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.successCta}
                >
                  <Text style={styles.successCtaText}>CONTINUE</Text>
                </LinearGradient>
              </Pressable>
            </View>
          </View>
        </Modal>
      </>
    </AuroraBackground>
  );
}

const styles = StyleSheet.create({
  loadingWrap: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  backgroundOrnaments: {
    ...StyleSheet.absoluteFillObject,
  },
  orb: {
    position: "absolute",
    borderRadius: 999,
  },
  orbTop: {
    width: 220,
    height: 220,
    top: -64,
    right: -74,
    opacity: 0.72,
  },
  orbBottom: {
    width: 260,
    height: 260,
    bottom: 94,
    left: -92,
    opacity: 0.7,
  },
  container: {
    flex: 1,
    backgroundColor: THEME_BG,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 170,
    backgroundColor: THEME_BG,
  },
  contentGrow: {
    flexGrow: 1,
  },
  headerBlock: {
    marginBottom: 14,
  },
  logoBadge: {
    alignSelf: "center",
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: "rgba(141,106,217,0.22)",
    backgroundColor: "rgba(255,255,255,0.8)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
    shadowColor: "#8D6AD9",
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  logoBadgeImage: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  section: {
    paddingHorizontal: 0,
    paddingVertical: 12,
    marginBottom: 16,
  },
  sectionDivider: {
    height: 1,
    backgroundColor: "rgba(41,24,47,0.08)",
    marginVertical: 16,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 12,
  },
  sectionTitle: {
    color: COLORS.primary,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "700",
  },
  sectionSubtitle: {
    marginTop: 3,
    color: COLORS.textMuted,
    fontSize: 11,
    lineHeight: 15,
  },
  segmentLabel: {
    color: COLORS.textStrong,
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 10,
  },
  inlineFieldLabel: {
    fontWeight: "700",
    backgroundColor: "rgba(141,106,217,0.1)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    overflow: "hidden",
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: "rgba(141,106,217,0.2)",
  },
  photoPreviewWrap: {
    alignSelf: "center",
    width: 170,
    height: 170,
    borderRadius: 80,
    marginTop: 2,
    marginBottom: 14,
  },
  photoPreviewRing: {
    flex: 1,
    borderRadius: 80,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(141,106,217,0.28)",
    backgroundColor: "rgba(255,255,255,0.96)",
    overflow: "hidden",
    shadowColor: "#8D6AD9",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 15,
    elevation: 2,
  },
  photoPreview: {
    width: "100%",
    height: "100%",
  },
  photoPlaceholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 18,
    backgroundColor: "rgba(255,255,255,0.96)",
  },
  photoIconWrap: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(141,106,217,0.08)",
    borderWidth: 0,
  },
  photoPlaceholderTitle: {
    color: COLORS.textStrong,
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
  },
  photoPlaceholderText: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: "600",
    textAlign: "center",
  },
  photoLoadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(40, 26, 45, 0.36)",
  },
  photoButton: {
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.5)",
    borderWidth: 1,
    borderColor: "rgba(141,106,217,0.35)",
  },
  photoButtonDisabled: {
    opacity: 0.6,
  },
  photoButtonText: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: "600",
  },
  coverNote: {
    marginTop: 6,
    color: COLORS.textMuted,
    fontSize: 11,
    textAlign: "center",
    opacity: 0.8,
  },
  title: {
    fontSize: 22,
    fontWeight: "800",
    color: COLORS.textStrong,
    textAlign: "center",
    marginBottom: 4,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.textMuted,
    textAlign: "center",
    marginTop: 2,
    lineHeight: 16,
  },
  input: {
    backgroundColor: "rgba(255,255,255,0.76)",
    color: COLORS.textStrong,
    borderRadius: 20,
    paddingHorizontal: 16,
    height: 48,
    paddingVertical: 0,
    marginBottom: 12,
    fontSize: 14,
    fontWeight: "400",
    borderWidth: 0.5,
    borderColor: "rgba(0,0,0,0.08)",
    textAlignVertical: "center",
  },
  textArea: {
    minHeight: 80,
    textAlignVertical: "top",
  },
  inputFocused: {
    borderColor: "rgba(141,106,217,0.6)",
    backgroundColor: "#FFFFFF",
    shadowColor: "#8D6AD9",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 2,
  },
  segmentBlock: {
    marginBottom: 14,
  },
 
  yearWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 2,
  },
  genderRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 2,
  },
  genderOption: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 25,
    borderWidth: 1,
    borderColor: "rgba(141,106,217,0.22)",
    backgroundColor: "rgba(255,255,255,0.7)",
    alignItems: "center",
  },
  genderOptionActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  genderOptionText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: "600",
  },
  genderOptionTextActive: {
    color: "#FFFFFF",
  },
  yearChip: {
    borderWidth: 1,
    borderColor: "#E5E5E5",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "#FFFFFF",
  },
  yearChipActive: {
    backgroundColor: "rgba(141,106,217,0.12)",
    borderColor: COLORS.primary,
  },
  yearChipText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: "600",
  },
  yearChipTextActive: {
    color: "#FFFFFF",
  },
  buttonOuter: {
    borderRadius: 20,
    overflow: "hidden",
    marginTop: 8,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 14,
    elevation: 6,
  },
  button: {
    borderRadius: 20,
    paddingVertical: 14,
    alignItems: "center",
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: "white",
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  bottomActions: {
    position: "absolute",
    left: 20,
    right: 20,
    bottom: 18,
    paddingBottom: 8,
  },
  loginLink: {
    borderRadius: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    overflow: "visible",
    alignItems: "center",
    marginTop: 10,
  },
  loginLinkGradient: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  loginLinkDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.secondary,
    opacity: 0.95,
  },
  loginLinkPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.9,
  },
  loginLinkText: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: "600",
    letterSpacing: 0.1,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  loginSubHint: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: "600",
  },
  loginPromptWrap: {
    alignItems: "center",
    gap: 0,
    paddingVertical: 16,
  },
  loginPromptRow: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  headerTitleWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  backSpacer: {
    width: 36,
    height: 36,
  },
  progressBarOuter: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 4,
    zIndex: 30,
    backgroundColor: "rgba(0,0,0,0)",
  },
  progressBar: {
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.primary,
  },
  stepIndicator: {
    color: "rgba(107,95,119,0.72)",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 2,
  },
  skipButton: {
    width: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  skipText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: "600",
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  backButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  wizardViewport: {
    width: "100%",
    overflow: "hidden",
    marginBottom: 8,
  },
  segmentedContainer: {
    width: "100%",
    height: 40,
    borderRadius: 50,
    backgroundColor: "rgba(255,255,255,0.9)",
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.04)",
    flexDirection: "row",
    position: "relative",
    overflow: "hidden",
  },
  segmentIndicator: {
    position: "absolute",
    top: 0,
    left: 0,
    bottom: 0,
    backgroundColor: COLORS.primary,
    borderRadius: 50,
    zIndex: 1,
  },
  segmentOption: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  segmentOptionLeft: {
    borderTopLeftRadius: 50,
    borderBottomLeftRadius: 50,
  },
  segmentOptionRight: {
    borderTopRightRadius: 50,
    borderBottomRightRadius: 50,
  },
  segmentOptionText: {
    color: COLORS.textStrong,
    fontSize: 13,
    fontWeight: "600",
  },
  segmentOptionTextActive: {
    color: "#FFFFFF",
  },
  wizardInner: {
    flexDirection: "row",
    width: "300%",
  },
  stepPane: {
    width: Dimensions.get("window").width,
    paddingRight: 20,
  },
  loginPromptLine: {
    flex: 1,
    height: 1,
    backgroundColor: "rgba(141,106,217,0.15)",
    maxWidth: 85,
  },
  loginPromptText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.1,
  },
  successModalRoot: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  successBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(27, 15, 44, 0.38)",
  },
  successCard: {
    width: "100%",
    maxWidth: 340,
    borderRadius: 20,
    paddingHorizontal: 20,
    paddingVertical: 20,
    backgroundColor: "rgba(255,255,255,0.98)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.84)",
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 6,
  },
  successIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
    backgroundColor: COLORS.primary,
  },
  successTitle: {
    color: COLORS.textStrong,
    fontSize: 24,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  successSubtitle: {
    marginTop: 6,
    color: COLORS.textMuted,
    fontSize: 14,
    lineHeight: 20,
  },
  successCtaOuter: {
    marginTop: 16,
    borderRadius: 15,
    overflow: "hidden",
    alignSelf: "flex-start",
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 3,
  },
  successCta: {
    borderRadius: 15,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  successCtaText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
});
