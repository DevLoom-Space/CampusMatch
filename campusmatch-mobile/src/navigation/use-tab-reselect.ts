import { useEffect, useRef } from "react";
import { useIsFocused } from "@react-navigation/native";
import {
  type MainTabKey,
  useTabReselectStore,
} from "@/src/navigation/tab-reselect-store";

export function useTabReselect(tab: MainTabKey, onReselect: () => void) {
  const isFocused = useIsFocused();
  const token = useTabReselectStore((state) => state.tokens[tab]);
  const lastHandledTokenRef = useRef(token);

  useEffect(() => {
    if (!isFocused) {
      lastHandledTokenRef.current = token;
      return;
    }

    if (token === lastHandledTokenRef.current) {
      return;
    }

    lastHandledTokenRef.current = token;
    onReselect();
  }, [isFocused, onReselect, token]);
}
