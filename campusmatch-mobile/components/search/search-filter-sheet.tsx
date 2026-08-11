import React, { useEffect, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppPalette } from "@/constants/palette";
import { AppFonts } from "@/constants/fonts";
import { YEAR_OPTIONS } from "@/constants/academic";
import {
  EMPTY_PEOPLE_SEARCH_FILTERS,
  countActivePeopleSearchFilters,
  type PeopleSearchFilters,
} from "@/src/api/search";

type SearchFilterSheetProps = {
  visible: boolean;
  filters: PeopleSearchFilters;
  /** Disables the "My campus only" row when the viewer has no campus set. */
  hasCampus?: boolean;
  onApply: (filters: PeopleSearchFilters) => void;
  onClose: () => void;
};

function ToggleRow({
  icon,
  label,
  description,
  value,
  disabled,
  onToggle,
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  description: string;
  value: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [
        styles.toggleRow,
        value && styles.toggleRowActive,
        disabled && styles.toggleRowDisabled,
        pressed && !disabled && styles.rowPressed,
      ]}
      onPress={disabled ? undefined : onToggle}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: !!disabled }}
    >
      <View style={[styles.toggleIconWrap, value && styles.toggleIconWrapActive]}>
        <Feather
          name={icon}
          size={16}
          color={value ? "#FFFFFF" : AppPalette.brand.primary}
        />
      </View>
      <View style={styles.toggleTextWrap}>
        <Text style={styles.toggleLabel}>{label}</Text>
        <Text style={styles.toggleDescription}>
          {disabled ? "Add your campus in profile settings first" : description}
        </Text>
      </View>
      <View style={[styles.checkbox, value && styles.checkboxActive]}>
        {value ? <Feather name="check" size={13} color="#FFFFFF" /> : null}
      </View>
    </Pressable>
  );
}

export function SearchFilterSheet({
  visible,
  filters,
  hasCampus = true,
  onApply,
  onClose,
}: SearchFilterSheetProps) {
  const insets = useSafeAreaInsets();

  // Draft state so edits are only committed on Apply. Re-seeded every time the
  // sheet opens, otherwise a cancelled edit would leak into the next open.
  const [draft, setDraft] = useState<PeopleSearchFilters>(filters);

  useEffect(() => {
    if (visible) {
      setDraft(filters);
    }
  }, [filters, visible]);

  const draftCount = countActivePeopleSearchFilters(draft);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <Pressable
          style={styles.backdropTouchable}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close filters"
        />

        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <View style={styles.grabber} />

          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Filters</Text>
            <Pressable
              onPress={() => setDraft(EMPTY_PEOPLE_SEARCH_FILTERS)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Reset all filters"
            >
              <Text style={[styles.resetText, draftCount === 0 && styles.resetTextDisabled]}>
                Reset
              </Text>
            </Pressable>
          </View>

          <ScrollView
            style={styles.sheetScroll}
            contentContainerStyle={styles.sheetScrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <ToggleRow
              icon="home"
              label="My campus only"
              description="Show people from your university"
              value={draft.sameCampusOnly}
              disabled={!hasCampus}
              onToggle={() =>
                setDraft((current) => ({
                  ...current,
                  sameCampusOnly: !current.sameCampusOnly,
                }))
              }
            />

            <ToggleRow
              icon="check-circle"
              label="Verified only"
              description="Only campus-verified profiles"
              value={draft.verifiedOnly}
              onToggle={() =>
                setDraft((current) => ({
                  ...current,
                  verifiedOnly: !current.verifiedOnly,
                }))
              }
            />

            <Text style={styles.groupLabel}>Year of study</Text>
            <View style={styles.chipWrap}>
              {YEAR_OPTIONS.map((year) => {
                const selected = draft.yearOfStudy === year;
                return (
                  <Pressable
                    key={year}
                    style={({ pressed }) => [
                      styles.optionChip,
                      selected && styles.optionChipActive,
                      pressed && styles.rowPressed,
                    ]}
                    // Tapping the selected year clears it, so the filter is
                    // removable without opening a separate menu.
                    onPress={() =>
                      setDraft((current) => ({
                        ...current,
                        yearOfStudy: current.yearOfStudy === year ? null : year,
                      }))
                    }
                    accessibilityRole="button"
                    accessibilityLabel={`Filter by ${year}`}
                    accessibilityState={{ selected }}
                  >
                    <Text
                      style={[styles.optionChipText, selected && styles.optionChipTextActive]}
                    >
                      {year}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.groupLabel}>Major</Text>
            <View style={styles.majorInputWrap}>
              <Feather name="book-open" size={15} color={AppPalette.text.secondary} />
              <TextInput
                style={styles.majorInput}
                placeholder="e.g. Computer Science"
                placeholderTextColor={AppPalette.text.muted}
                value={draft.major}
                onChangeText={(text) =>
                  setDraft((current) => ({ ...current, major: text }))
                }
                autoCorrect={false}
                returnKeyType="done"
                accessibilityLabel="Filter by major"
              />
              {draft.major ? (
                <Pressable
                  onPress={() => setDraft((current) => ({ ...current, major: "" }))}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Clear major filter"
                >
                  <Feather name="x" size={15} color={AppPalette.text.secondary} />
                </Pressable>
              ) : null}
            </View>
            <Text style={styles.helperText}>Matches any part of the major name.</Text>
          </ScrollView>

          <Pressable
            style={({ pressed }) => [styles.applyButton, pressed && styles.rowPressed]}
            onPress={() => onApply(draft)}
            accessibilityRole="button"
            accessibilityLabel="Apply filters"
          >
            <Text style={styles.applyButtonText}>
              {draftCount > 0 ? `Apply ${draftCount} filter${draftCount > 1 ? "s" : ""}` : "Apply"}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(30,15,45,0.42)",
  },
  backdropTouchable: {
    flex: 1,
  },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 8,
    maxHeight: "82%",
  },
  grabber: {
    alignSelf: "center",
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#E1D8EF",
    marginBottom: 12,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  sheetTitle: {
    fontFamily: AppFonts.heading,
    fontSize: 19,
    color: AppPalette.text.primary,
    letterSpacing: -0.3,
  },
  resetText: {
    fontFamily: AppFonts.bodySemiBold,
    fontSize: 13,
    color: AppPalette.brand.primary,
  },
  resetTextDisabled: {
    color: "#BDB2CC",
  },
  sheetScroll: {
    flexGrow: 0,
  },
  sheetScrollContent: {
    paddingBottom: 12,
  },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#EDE7F6",
    backgroundColor: "#FCFBFE",
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 10,
  },
  toggleRowActive: {
    borderColor: AppPalette.brand.primary,
    backgroundColor: "#F6F4FF",
  },
  toggleRowDisabled: {
    opacity: 0.5,
  },
  rowPressed: {
    opacity: 0.85,
  },
  toggleIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EFEAFD",
  },
  toggleIconWrapActive: {
    backgroundColor: AppPalette.brand.primary,
  },
  toggleTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  toggleLabel: {
    fontFamily: AppFonts.bodySemiBold,
    fontSize: 14,
    color: AppPalette.text.primary,
  },
  toggleDescription: {
    fontFamily: AppFonts.body,
    fontSize: 11.5,
    color: AppPalette.text.secondary,
    marginTop: 2,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: "#D8CEEC",
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxActive: {
    backgroundColor: AppPalette.brand.primary,
    borderColor: AppPalette.brand.primary,
  },
  groupLabel: {
    fontFamily: AppFonts.bodySemiBold,
    fontSize: 11,
    letterSpacing: 0.7,
    textTransform: "uppercase",
    color: AppPalette.text.secondary,
    marginTop: 10,
    marginBottom: 9,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  optionChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#E4DCF5",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  optionChipActive: {
    backgroundColor: AppPalette.brand.primary,
    borderColor: AppPalette.brand.primary,
  },
  optionChipText: {
    fontFamily: AppFonts.bodyMedium,
    fontSize: 12.5,
    color: AppPalette.text.secondary,
  },
  optionChipTextActive: {
    color: "#FFFFFF",
  },
  majorInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E4DCF5",
    backgroundColor: "#FCFBFE",
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === "ios" ? 11 : 4,
  },
  majorInput: {
    flex: 1,
    fontFamily: AppFonts.body,
    fontSize: 14,
    color: AppPalette.text.primary,
    paddingVertical: 4,
  },
  helperText: {
    fontFamily: AppFonts.body,
    fontSize: 11,
    color: AppPalette.text.muted,
    marginTop: 7,
  },
  applyButton: {
    marginTop: 14,
    borderRadius: 16,
    backgroundColor: AppPalette.brand.primary,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
  },
  applyButtonText: {
    fontFamily: AppFonts.bodySemiBold,
    fontSize: 14.5,
    color: "#FFFFFF",
  },
});
