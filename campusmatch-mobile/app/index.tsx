import { useAuthStore } from "@/src/api/store/authStore";
import { Redirect } from "expo-router";
import { ActivityIndicator, Text, View } from "react-native";

export default function Index() {
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);

  if (!hasHydrated) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#FFF7FB",
        }}
      >
        <ActivityIndicator size="small" color="#F45F7A" />
        <Text style={{ marginTop: 8, color: "#3D3046", fontWeight: "600" }}>
          Loading...
        </Text>
      </View>
    );
  }

  if (accessToken) {
    return <Redirect href="/(tabs)/home" />;
  }

  return <Redirect href="/login" />;
}
