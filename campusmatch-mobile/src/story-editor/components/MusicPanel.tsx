import React, { useMemo } from "react";
import { MaterialIcons } from "@expo/vector-icons";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Slider from "@react-native-community/slider";
import type { StoryMusicElement } from "../types";

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  audioUri: string;
  coverArt: string | null;
  trending?: boolean;
  recommended?: boolean;
}

interface MusicPanelProps {
  query: string;
  tracks: MusicTrack[];
  selectedMusic: StoryMusicElement | null;
  previewingTrackId: string | null;
  isVideoStory: boolean;
  onQueryChange: (value: string) => void;
  onPreviewTrack: (track: MusicTrack) => void;
  onSelectTrack: (track: MusicTrack) => void;
  onUpdateSelectedMusic: (patch: Partial<StoryMusicElement>) => void;
  onRemoveMusic: () => void;
}

function TrackItem({
  item,
  selected,
  previewing,
  onPreview,
  onSelect,
}: {
  item: MusicTrack;
  selected: boolean;
  previewing: boolean;
  onPreview: () => void;
  onSelect: () => void;
}) {
  return (
    <View style={[styles.trackItem, selected && styles.trackItemSelected]}>
      <View style={styles.trackMeta}>
        <Text style={styles.trackTitle} numberOfLines={1}>
          {item.title}
        </Text>
        <Text style={styles.trackArtist} numberOfLines={1}>
          {item.artist}
        </Text>
      </View>
      <View style={styles.trackActions}>
        <Pressable onPress={onPreview} style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
          <MaterialIcons name={previewing ? "pause-circle-filled" : "play-circle-fill"} size={24} color="#F8F0FF" />
        </Pressable>
        <Pressable onPress={onSelect} style={({ pressed }) => [styles.selectButton, pressed && styles.pressed]}>
          <Text style={styles.selectLabel}>{selected ? "Selected" : "Use"}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function MusicPanel({
  query,
  tracks,
  selectedMusic,
  previewingTrackId,
  isVideoStory,
  onQueryChange,
  onPreviewTrack,
  onSelectTrack,
  onUpdateSelectedMusic,
  onRemoveMusic,
}: MusicPanelProps) {
  const lower = query.trim().toLowerCase();

  const filteredTracks = useMemo(() => {
    if (!lower) return tracks;
    return tracks.filter((item) => `${item.title} ${item.artist}`.toLowerCase().includes(lower));
  }, [lower, tracks]);

  const trendingTracks = useMemo(() => filteredTracks.filter((item) => item.trending).slice(0, 6), [filteredTracks]);
  const recommendedTracks = useMemo(
    () => filteredTracks.filter((item) => item.recommended).slice(0, 6),
    [filteredTracks],
  );

  const durationPresets = [10, 15, 20];
  const volumePresets = [0.35, 0.6, 0.8, 1];

  return (
    <View style={styles.container}>
      <TextInput
        value={query}
        onChangeText={onQueryChange}
        placeholder="Search songs or artists"
        placeholderTextColor="#9280A4"
        style={styles.searchInput}
      />

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Trending</Text>
          {(trendingTracks.length ? trendingTracks : filteredTracks.slice(0, 6)).map((item) => (
            <TrackItem
              key={`trend-${item.id}`}
              item={item}
              selected={selectedMusic?.trackId === item.id}
              previewing={previewingTrackId === item.id}
              onPreview={() => onPreviewTrack(item)}
              onSelect={() => onSelectTrack(item)}
            />
          ))}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Recommended</Text>
          {(recommendedTracks.length ? recommendedTracks : filteredTracks.slice(6, 12)).map((item) => (
            <TrackItem
              key={`rec-${item.id}`}
              item={item}
              selected={selectedMusic?.trackId === item.id}
              previewing={previewingTrackId === item.id}
              onPreview={() => onPreviewTrack(item)}
              onSelect={() => onSelectTrack(item)}
            />
          ))}
        </View>

        {selectedMusic ? (
          <View style={styles.section}>
            <View style={styles.selectedHeader}>
              <Text style={styles.sectionTitle}>Selected Song</Text>
              <Pressable onPress={onRemoveMusic} style={({ pressed }) => [styles.removeButton, pressed && styles.pressed]}>
                <Text style={styles.removeLabel}>Remove</Text>
              </Pressable>
            </View>
            <Text style={styles.songLabel}>{selectedMusic.title} - {selectedMusic.artist}</Text>

            <View style={styles.sliderRow}>
              <Text style={styles.sliderLabel}>Start Time: {selectedMusic.startTime.toFixed(1)}s</Text>
              <Slider
                value={selectedMusic.startTime}
                minimumValue={0}
                maximumValue={30}
                step={0.5}
                minimumTrackTintColor="#FF7DA9"
                maximumTrackTintColor="rgba(255,255,255,0.24)"
                thumbTintColor="#FFEAF5"
                onValueChange={(value) => onUpdateSelectedMusic({ startTime: value })}
              />
            </View>

            <View style={styles.sliderRow}>
              <Text style={styles.sliderLabel}>Clip Duration: {selectedMusic.duration.toFixed(1)}s</Text>
              <Slider
                value={selectedMusic.duration}
                minimumValue={5}
                maximumValue={30}
                step={0.5}
                minimumTrackTintColor="#8FD6FF"
                maximumTrackTintColor="rgba(255,255,255,0.24)"
                thumbTintColor="#EAF7FF"
                onValueChange={(value) => onUpdateSelectedMusic({ duration: value })}
              />
              <View style={styles.quickRow}>
                {durationPresets.map((value) => {
                  const active = Math.abs(selectedMusic.duration - value) < 0.51;
                  return (
                    <Pressable
                      key={`dur-${value}`}
                      onPress={() => onUpdateSelectedMusic({ duration: value })}
                      style={({ pressed }) => [styles.quickPill, active && styles.quickPillActive, pressed && styles.pressed]}
                    >
                      <Text style={[styles.quickLabel, active && styles.quickLabelActive]}>{value}s</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.sliderRow}>
              <Text style={styles.sliderLabel}>Music Volume: {(selectedMusic.volume * 100).toFixed(0)}%</Text>
              <Slider
                value={selectedMusic.volume}
                minimumValue={0}
                maximumValue={1}
                step={0.05}
                minimumTrackTintColor="#A9FFCF"
                maximumTrackTintColor="rgba(255,255,255,0.24)"
                thumbTintColor="#EFFFF7"
                onValueChange={(value) => onUpdateSelectedMusic({ volume: value })}
              />
              <View style={styles.quickRow}>
                {volumePresets.map((value) => {
                  const active = Math.abs(selectedMusic.volume - value) < 0.051;
                  return (
                    <Pressable
                      key={`vol-${value}`}
                      onPress={() => onUpdateSelectedMusic({ volume: value })}
                      style={({ pressed }) => [styles.quickPill, active && styles.quickPillActive, pressed && styles.pressed]}
                    >
                      <Text style={[styles.quickLabel, active && styles.quickLabelActive]}>{Math.round(value * 100)}%</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {isVideoStory ? (
              <View style={styles.sliderRow}>
                <Text style={styles.sliderLabel}>
                  Original Video Volume: {(selectedMusic.originalMediaVolume * 100).toFixed(0)}%
                </Text>
                <Slider
                  value={selectedMusic.originalMediaVolume}
                  minimumValue={0}
                  maximumValue={1}
                  step={0.05}
                  minimumTrackTintColor="#FFD38A"
                  maximumTrackTintColor="rgba(255,255,255,0.24)"
                  thumbTintColor="#FFF4E2"
                  onValueChange={(value) => onUpdateSelectedMusic({ originalMediaVolume: value })}
                />
              </View>
            ) : null}

            <View style={styles.toggleRow}>
              <Pressable
                onPress={() => onUpdateSelectedMusic({ isMuted: !selectedMusic.isMuted })}
                style={({ pressed }) => [styles.toggleButton, selectedMusic.isMuted && styles.toggleButtonActive, pressed && styles.pressed]}
              >
                <Text style={styles.toggleLabel}>{selectedMusic.isMuted ? "Unmute" : "Mute"}</Text>
              </Pressable>
              <Text style={styles.subtleText}>Story duration indicator: {selectedMusic.duration.toFixed(1)}s</Text>
            </View>
          </View>
        ) : (
          <View style={styles.placeholderCard}>
            <Text style={styles.placeholderTitle}>No track selected</Text>
            <Text style={styles.placeholderText}>Pick a song to add a music sticker, waveform pulse, and playback in preview mode.</Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.14)",
    backgroundColor: "rgba(16,9,23,0.95)",
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 12,
    maxHeight: 320,
  },
  searchInput: {
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#F7EDFF",
    backgroundColor: "rgba(255,255,255,0.06)",
    marginBottom: 8,
  },
  scroll: {
    maxHeight: 250,
  },
  scrollContent: {
    gap: 12,
    paddingBottom: 6,
  },
  section: {
    gap: 8,
  },
  sectionTitle: {
    color: "#FCEFFF",
    fontSize: 13,
    fontWeight: "800",
  },
  trackItem: {
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 9,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  trackItemSelected: {
    borderColor: "rgba(255,170,205,0.55)",
    backgroundColor: "rgba(255,119,167,0.2)",
  },
  trackMeta: {
    flex: 1,
    gap: 2,
  },
  trackTitle: {
    color: "#FCEEFE",
    fontWeight: "700",
    fontSize: 13,
  },
  trackArtist: {
    color: "#C9B9D7",
    fontSize: 12,
  },
  trackActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconButton: {
    borderRadius: 14,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  selectButton: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "rgba(255,255,255,0.11)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  selectLabel: {
    color: "#F8EEFF",
    fontWeight: "700",
    fontSize: 12,
  },
  selectedHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  removeButton: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "rgba(255,106,147,0.2)",
    borderWidth: 1,
    borderColor: "rgba(255,144,176,0.3)",
  },
  removeLabel: {
    color: "#FFDCE8",
    fontWeight: "700",
    fontSize: 12,
  },
  songLabel: {
    color: "#F9EEFF",
    fontWeight: "700",
    fontSize: 12,
    marginTop: 2,
  },
  sliderRow: {
    gap: 2,
  },
  sliderLabel: {
    color: "#D2C2E0",
    fontSize: 12,
    fontWeight: "600",
  },
  quickRow: {
    flexDirection: "row",
    gap: 6,
    marginTop: 4,
    flexWrap: "wrap",
  },
  quickPill: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
  },
  quickPillActive: {
    backgroundColor: "rgba(255,126,174,0.26)",
    borderColor: "rgba(255,191,218,0.48)",
  },
  quickLabel: {
    color: "#D9CBE5",
    fontWeight: "700",
    fontSize: 11,
  },
  quickLabelActive: {
    color: "#FFEFF7",
  },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  toggleButton: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  toggleButtonActive: {
    backgroundColor: "rgba(255,140,172,0.25)",
    borderColor: "rgba(255,176,204,0.42)",
  },
  toggleLabel: {
    color: "#FDEFFD",
    fontWeight: "700",
    fontSize: 12,
  },
  subtleText: {
    color: "#A899B5",
    fontSize: 11,
  },
  placeholderCard: {
    borderRadius: 14,
    padding: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    gap: 4,
  },
  placeholderTitle: {
    color: "#FAEEFF",
    fontWeight: "700",
  },
  placeholderText: {
    color: "#B7A7C6",
    fontSize: 12,
    lineHeight: 18,
  },
  pressed: {
    opacity: 0.85,
  },
});
