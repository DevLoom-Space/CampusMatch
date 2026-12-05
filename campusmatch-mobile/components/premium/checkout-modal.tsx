import React, { useCallback, useEffect, useState } from "react";
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  ActivityIndicator,
  Linking,
} from "react-native";
import { SolidSurface } from "@/components/ui/solid-surface";
import { LinearGradient } from "expo-linear-gradient";
import { MaterialIcons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeIn, FadeOut, SlideInUp } from "react-native-reanimated";
import { AppPalette } from "@/constants/palette";
import { PlanCode } from "@/src/payments/use-payment-initiation";

const COLORS = {
  primary: AppPalette.brand.primary,
  surface: AppPalette.background.surfaceSoft,
  text: AppPalette.text.primary,
  lightText: AppPalette.text.secondary,
  border: AppPalette.neutral.borderSubtle,
  success: "#0BCB1F",
  error: "#FF4757",
};

export type CheckoutModalProps = {
  isVisible: boolean;
  planCode: PlanCode;
  planName: string;
  price: string;
  perks: string[];
  userEmail: string;
  userPhone?: string;
  onClose: () => void;
  isPending?: boolean;
  onInitiatePayment: (planCode: PlanCode) => Promise<string | null>;
};

export const CheckoutModal = React.forwardRef<View, CheckoutModalProps>(
  (
    {
      isVisible,
      planCode,
      planName,
      price,
      perks,
      userEmail,
      userPhone,
      onClose,
      isPending = false,
      onInitiatePayment,
    },
    ref
  ) => {
    const insets = useSafeAreaInsets();
    const [isProcessing, setIsProcessing] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Reset state when modal opens
    useEffect(() => {
      if (isVisible) {
        setError(null);
      }
    }, [isVisible]);

    const handlePayment = useCallback(async () => {
      setIsProcessing(true);
      setError(null);

      try {
        const checkoutLink = await onInitiatePayment(planCode);
        if (checkoutLink) {
          // Open the checkout link in browser
          try {
            await Linking.openURL(checkoutLink);
          } catch (linkError) {
            console.error("Failed to open checkout link:", linkError);
            setError("Could not open payment page. Please try again.");
          }
        } else {
          setError("Failed to initialize payment. Please try again.");
        }
      } catch (err: any) {
        console.error("Payment error:", err);
        const message =
          err?.response?.data?.detail ||
          err?.message ||
          "Payment initialization failed. Please try again.";
        setError(message);
      } finally {
        setIsProcessing(false);
      }
    }, [planCode, onInitiatePayment]);

    const totalProcessing = isPending || isProcessing;

    return (
      <Modal
        visible={isVisible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={onClose}
      >
        <SolidSurface intensity={80} style={styles.blurContainer}>
          <Animated.View
            style={[styles.container, { paddingTop: insets.top + 12 }]}
            entering={FadeIn.duration(300)}
            exiting={FadeOut.duration(200)}
          >
            {/* Close button */}
            <Pressable style={styles.closeButton} onPress={onClose} hitSlop={10}>
              <MaterialIcons name="close" size={24} color={COLORS.text} />
            </Pressable>

            <ScrollView
              style={styles.content}
              contentContainerStyle={styles.contentInner}
              showsVerticalScrollIndicator={false}
            >
              {/* Header */}
              <Animated.View entering={SlideInUp.delay(100)} style={styles.header}>
                <LinearGradient
                  colors={["#FF7CA8", "#D967D2"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.iconCircle}
                >
                  <MaterialCommunityIcons name="lock-check" size={28} color="#FFFFFF" />
                </LinearGradient>
                <Text style={styles.title}>Secure Checkout</Text>
                <Text style={styles.subtitle}>Complete your premium upgrade</Text>
              </Animated.View>

              {/* Plan Summary */}
              <Animated.View entering={SlideInUp.delay(150)} style={styles.cardWrapper}>
                <View style={styles.innerCard}>
                  <View style={styles.summaryContent}>
                    <View style={styles.summaryLeft}>
                      <Text style={styles.summaryLabel}>Selected Plan</Text>
                      <Text style={styles.summaryPlan}>{planName}</Text>
                      <Text style={styles.summaryPerksLabel}>Includes {perks.length} features</Text>
                    </View>
                    <View style={styles.summaryRight}>
                      <Text style={styles.priceLabel}>Total</Text>
                      <Text style={styles.price}>{price}</Text>
                    </View>
                  </View>
                </View>
              </Animated.View>

              {/* Plan Features */}
              <Animated.View entering={SlideInUp.delay(200)} style={styles.cardWrapper}>
                <View style={styles.innerCard}>
                  <Text style={styles.featureTitle}>What You&apos;ll Get:</Text>
                  {perks.map((perk, index) => (
                    <View key={index} style={styles.featureRow}>
                      <MaterialIcons
                        name="check-circle"
                        size={18}
                        color={COLORS.success}
                        style={styles.featureIcon}
                      />
                      <Text style={styles.featureText}>{perk}</Text>
                    </View>
                  ))}
                </View>
              </Animated.View>

              {/* Payment Details */}
              <Animated.View entering={SlideInUp.delay(250)} style={styles.cardWrapper}>
                <View style={styles.innerCard}>
                  <Text style={styles.detailsTitle}>Payment Info</Text>

                  <View style={styles.detailRow}>
                    <View style={styles.detailLabel}>
                      <MaterialIcons name="mail" size={16} color={COLORS.lightText} />
                      <Text style={styles.detailLabelText}>Email</Text>
                    </View>
                    <Text style={styles.detailValue}>{userEmail}</Text>
                  </View>

                  {userPhone ? (
                    <View style={styles.detailRow}>
                      <View style={styles.detailLabel}>
                        <MaterialIcons name="phone" size={16} color={COLORS.lightText} />
                        <Text style={styles.detailLabelText}>Phone</Text>
                      </View>
                      <Text style={styles.detailValue}>{userPhone}</Text>
                    </View>
                  ) : null}

                  <View style={[styles.detailRow, styles.detailRowBold]}>
                    <Text style={styles.detailLabelText}>Amount</Text>
                    <Text style={styles.amountValue}>{price}</Text>
                  </View>
                </View>
              </Animated.View>

              {/* Trust Badges */}
              <Animated.View entering={SlideInUp.delay(300)} style={styles.badgeRow}>
                <View style={styles.badge}>
                  <MaterialCommunityIcons name="shield-check" size={16} color={COLORS.success} />
                  <Text style={styles.badgeText}>Secure Payments</Text>
                </View>
                <View style={styles.badge}>
                  <MaterialIcons name="verified" size={16} color={COLORS.success} />
                  <Text style={styles.badgeText}>Verified Provider</Text>
                </View>
              </Animated.View>

              {/* Error Message */}
              {error ? (
                <Animated.View entering={SlideInUp.delay(250)} style={styles.errorContainer}>
                  <View style={styles.errorContent}>
                    <MaterialIcons name="error-outline" size={18} color={COLORS.error} />
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                </Animated.View>
              ) : null}

              {/* Payment Button */}
              <Animated.View entering={SlideInUp.delay(350)} style={styles.buttonContainer}>
                <Pressable
                  onPress={handlePayment}
                  disabled={totalProcessing}
                  style={({ pressed }) => [
                    styles.primaryButtonOuter,
                    pressed && styles.primaryButtonPressed,
                    totalProcessing && styles.primaryButtonDisabled,
                  ]}
                >
                  <LinearGradient
                    colors={
                      totalProcessing ? ["#E0E0E0", "#D0D0D0"] : ["#FF7CA8", "#D967D2"]
                    }
                    start={{ x: 0, y: 0.2 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.primaryButton}
                  >
                    {totalProcessing ? (
                      <>
                        <ActivityIndicator size="small" color="#FFFFFF" />
                        <Text style={styles.primaryButtonText}>Processing...</Text>
                      </>
                    ) : (
                      <>
                        <MaterialCommunityIcons name="lock" size={18} color="#FFFFFF" />
                        <Text style={styles.primaryButtonText}>Continue to Payment</Text>
                      </>
                    )}
                  </LinearGradient>
                </Pressable>

                <Pressable
                  onPress={onClose}
                  disabled={totalProcessing}
                  style={styles.secondaryButton}
                >
                  <Text
                    style={[
                      styles.secondaryButtonText,
                      totalProcessing && { opacity: 0.5 },
                    ]}
                  >
                    Maybe later
                  </Text>
                </Pressable>
              </Animated.View>

              {/* Secure disclaimer */}
              <View style={styles.disclaimer}>
                <Text style={styles.disclaimerText}>
                  Your payment is processed securely by Flutterwave. Your subscription will activate
                  immediately upon successful payment.
                </Text>
              </View>
            </ScrollView>
          </Animated.View>
        </SolidSurface>
      </Modal>
    );
  }
);

CheckoutModal.displayName = "CheckoutModal";

const styles = StyleSheet.create({
  blurContainer: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.4)",
    justifyContent: "center",
  },
  container: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingBottom: 24,
  },
  closeButton: {
    position: "absolute",
    top: 12,
    right: 16,
    zIndex: 10,
    width: 44,
    height: 44,
    justifyContent: "center",
    alignItems: "center",
  },
  content: {
    flex: 1,
    maxHeight: "90%",
    borderRadius: 24,
  },
  contentInner: {
    paddingHorizontal: 16,
    paddingTop: 48,
    paddingBottom: 24,
    gap: 16,
  },
  header: {
    alignItems: "center",
    marginBottom: 8,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
    shadowColor: "#FF7CA8",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
  title: {
    fontSize: 24,
    fontWeight: "700",
    color: COLORS.text,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    color: COLORS.lightText,
    marginTop: 4,
  },
  cardWrapper: {
    marginVertical: 4,
  },
  innerCard: {
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.15)",
    paddingVertical: 16,
    paddingHorizontal: 16,
    gap: 12,
  },
  summaryContent: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  summaryLeft: {
    flex: 1,
  },
  summaryRight: {
    alignItems: "flex-end",
  },
  summaryLabel: {
    fontSize: 12,
    color: COLORS.lightText,
    fontWeight: "500",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  summaryPlan: {
    fontSize: 18,
    fontWeight: "700",
    color: COLORS.text,
    marginTop: 4,
  },
  summaryPerksLabel: {
    fontSize: 12,
    color: COLORS.lightText,
    marginTop: 6,
  },
  priceLabel: {
    fontSize: 11,
    color: COLORS.lightText,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  price: {
    fontSize: 20,
    fontWeight: "700",
    color: COLORS.primary,
    marginTop: 4,
  },
  featureTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.text,
    marginBottom: 8,
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  featureIcon: {
    marginTop: 2,
    minWidth: 18,
  },
  featureText: {
    fontSize: 13,
    color: COLORS.text,
    lineHeight: 18,
    flex: 1,
  },
  detailsTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.text,
    marginBottom: 4,
  },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderRadius: 10,
  },
  detailRowBold: {
    backgroundColor: "rgba(255, 124, 168, 0.1)",
    marginTop: 8,
  },
  detailLabel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  detailLabelText: {
    fontSize: 13,
    color: COLORS.lightText,
    fontWeight: "500",
  },
  detailValue: {
    fontSize: 13,
    color: COLORS.text,
    fontWeight: "500",
  },
  amountValue: {
    fontSize: 16,
    color: COLORS.primary,
    fontWeight: "700",
  },
  badgeRow: {
    flexDirection: "row",
    gap: 12,
    marginVertical: 8,
  },
  badge: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: "rgba(11, 203, 31, 0.08)",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(11, 203, 31, 0.2)",
  },
  badgeText: {
    fontSize: 12,
    color: COLORS.success,
    fontWeight: "600",
  },
  errorContainer: {
    marginVertical: 8,
  },
  errorContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: "rgba(255, 71, 87, 0.1)",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255, 71, 87, 0.3)",
  },
  errorText: {
    fontSize: 13,
    color: COLORS.error,
    fontWeight: "500",
    flex: 1,
  },
  buttonContainer: {
    gap: 12,
    marginTop: 8,
  },
  primaryButtonOuter: {
    overflow: "hidden",
    borderRadius: 14,
  },
  primaryButtonPressed: {
    opacity: 0.9,
  },
  primaryButtonDisabled: {
    opacity: 0.7,
  },
  primaryButton: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 16,
    paddingHorizontal: 20,
    gap: 10,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#FFFFFF",
    letterSpacing: 0.3,
  },
  secondaryButton: {
    paddingVertical: 14,
    alignItems: "center",
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.text,
  },
  disclaimer: {
    marginTop: 12,
    paddingHorizontal: 4,
  },
  disclaimerText: {
    fontSize: 11,
    color: COLORS.lightText,
    lineHeight: 16,
    textAlign: "center",
  },
});
