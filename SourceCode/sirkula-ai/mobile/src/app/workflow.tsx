import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { COLORS, FONTS, RADIUS, SHADOWS, TYPOGRAPHY } from "@/config/theme";
import { ROLE_HOME_ROUTE, ROLE_SHORT_LABELS } from "@/lib/roles";
import { useActorStore } from "@/store/useActorStore";

const FLOW_STEPS = [
  {
    number: "01",
    title: "Foto",
    description: "Donor memotret makanan berlebih atau memilih foto dari galeri.",
    icon: "camera-outline" as const,
  },
  {
    number: "02",
    title: "AI",
    description:
      "Vision AI mengestimasi menu, porsi, berat, kategori risiko, dan rekomendasi wadah.",
    icon: "sparkles-outline" as const,
  },
  {
    number: "03",
    title: "Timer Bio-Thermal",
    description:
      "Parameter waktu paparan dan suhu membantu menghitung jendela aman pangan.",
    icon: "timer-outline" as const,
  },
];

const RESCUE_TIERS = [
  {
    title: "Tier 1",
    subtitle: "Konsumsi manusia",
    detail: "Prioritas pertama untuk pangan yang masih layak dan aman.",
    icon: "people-outline" as const,
    color: COLORS.primary,
    backgroundColor: COLORS.primaryLight,
  },
  {
    title: "Tier 2",
    subtitle: "Pakan ternak / maggot",
    detail: "Pemanfaatan berikutnya jika pangan tidak terserap pada Tier 1.",
    icon: "leaf-outline" as const,
    color: COLORS.amberDark,
    backgroundColor: COLORS.amberLight,
  },
  {
    title: "Tier 3",
    subtitle: "Kompos organik",
    detail: "Biomassa yang tidak sesuai untuk konsumsi atau pakan diarahkan ke kompos.",
    icon: "flower-outline" as const,
    color: COLORS.info,
    backgroundColor: COLORS.infoLight,
  },
];

export default function WorkflowScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isAuthenticated = useActorStore((state) => state.isAuthenticated);
  const hasOnboarded = useActorStore((state) => state.hasOnboarded);
  const activeRole = useActorStore((state) => state.activeRole);

  const continueToApp = () => {
    if (isAuthenticated) {
      router.replace(ROLE_HOME_ROUTE[activeRole]);
    } else if (hasOnboarded) {
      router.replace("/login");
    } else {
      router.replace("/onboarding");
    }
  };

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <LinearGradient
        colors={[COLORS.primary, COLORS.primaryDark]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 24,
            paddingBottom: insets.bottom + 24,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={styles.brandMark}>
            <Ionicons name="sync-outline" size={22} color={COLORS.primary} />
          </View>
          <Text style={styles.eyebrow}>ALUR PENYELAMATAN PANGAN</Text>
          <Text style={styles.title}>Dari Foto ke Manfaat</Text>
          <Text style={styles.intro}>
            SIRKULA-AI mencatat surplus, memperkirakan jendela aman, lalu
            mengarahkannya ke jalur pemanfaatan yang sesuai.
          </Text>
        </View>

        <View style={styles.steps}>
          {FLOW_STEPS.map((step, index) => (
            <View key={step.number} style={styles.stepGroup}>
              <View style={styles.stepCard}>
                <View style={styles.stepIcon}>
                  <Ionicons name={step.icon} size={22} color={COLORS.primary} />
                </View>
                <View style={styles.stepCopy}>
                  <Text style={styles.stepNumber}>LANGKAH {step.number}</Text>
                  <Text style={styles.stepTitle}>{step.title}</Text>
                  <Text style={styles.stepDescription}>{step.description}</Text>
                </View>
              </View>
              {index < FLOW_STEPS.length - 1 ? (
                <View style={styles.connector}>
                  <Ionicons
                    name="arrow-down"
                    size={18}
                    color="rgba(255,255,255,0.82)"
                  />
                </View>
              ) : null}
            </View>
          ))}
        </View>

        <View style={styles.tierSection}>
          <Text style={styles.tierHeading}>LALU, JALUR TIER BERJENJANG</Text>
          {RESCUE_TIERS.map((tier, index) => (
            <View key={tier.title}>
              {index === 0 ? (
                <View style={styles.connector}>
                  <Ionicons
                    name="arrow-down"
                    size={18}
                    color="rgba(255,255,255,0.82)"
                  />
                </View>
              ) : (
                <View style={styles.tierConnector}>
                  <Ionicons
                    name="arrow-down"
                    size={16}
                    color="rgba(255,255,255,0.82)"
                  />
                </View>
              )}
              <View style={[styles.tierCard, { backgroundColor: tier.backgroundColor }]}>
                <View style={[styles.tierIcon, { backgroundColor: tier.color }]}>
                  <Ionicons name={tier.icon} size={19} color={COLORS.surface} />
                </View>
                <View style={styles.tierCopy}>
                  <Text style={[styles.tierTitle, { color: tier.color }]}>
                    {tier.title} · {tier.subtitle}
                  </Text>
                  <Text style={styles.tierDetail}>{tier.detail}</Text>
                </View>
              </View>
            </View>
          ))}
        </View>

        <Text style={styles.disclaimer}>
          Hasil AI dan timer adalah estimasi pendukung. Pemeriksaan pangan dan
          keputusan keselamatan tetap memerlukan tanggung jawab manusia.
        </Text>

        {isAuthenticated ? (
          <Text style={styles.sessionHint}>
            Sesi tersimpan · {ROLE_SHORT_LABELS[activeRole]}
          </Text>
        ) : null}
        <Button
          label={isAuthenticated ? "Lanjut ke Akun" : "Lanjut"}
          variant="outline"
          size="lg"
          rightIcon={
            <Ionicons
              name="arrow-forward"
              size={18}
              color={COLORS.primary}
            />
          }
          onPress={continueToApp}
          style={styles.continueButton}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.primaryDark,
  },
  content: {
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
    paddingHorizontal: 20,
  },
  header: {
    alignItems: "center",
    marginBottom: 22,
  },
  brandMark: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: COLORS.surface,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 12,
  },
  eyebrow: {
    fontFamily: FONTS.bold,
    fontSize: 10,
    letterSpacing: 1.4,
    color: "rgba(255,255,255,0.78)",
    textAlign: "center",
  },
  title: {
    ...TYPOGRAPHY.h1,
    color: COLORS.surface,
    textAlign: "center",
    marginTop: 7,
  },
  intro: {
    ...TYPOGRAPHY.body,
    color: "rgba(255,255,255,0.88)",
    textAlign: "center",
    marginTop: 8,
    maxWidth: 370,
  },
  steps: {
    gap: 0,
  },
  stepGroup: {
    alignItems: "center",
  },
  stepCard: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.surface,
    ...SHADOWS.sm,
  },
  stepIcon: {
    width: 46,
    height: 46,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
    justifyContent: "center",
    alignItems: "center",
  },
  stepCopy: {
    flex: 1,
  },
  stepNumber: {
    fontFamily: FONTS.bold,
    fontSize: 9,
    letterSpacing: 1,
    color: COLORS.primary,
  },
  stepTitle: {
    ...TYPOGRAPHY.h3,
    marginTop: 2,
  },
  stepDescription: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textMuted,
    marginTop: 3,
  },
  connector: {
    height: 28,
    justifyContent: "center",
    alignItems: "center",
  },
  tierSection: {
    marginTop: 6,
  },
  tierHeading: {
    fontFamily: FONTS.bold,
    fontSize: 10,
    letterSpacing: 1.1,
    color: "rgba(255,255,255,0.88)",
    textAlign: "center",
    marginBottom: 2,
  },
  tierConnector: {
    height: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  tierCard: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    padding: 12,
    borderRadius: RADIUS.md,
  },
  tierIcon: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.sm,
    justifyContent: "center",
    alignItems: "center",
  },
  tierCopy: {
    flex: 1,
  },
  tierTitle: {
    fontFamily: FONTS.bold,
    fontSize: 12,
  },
  tierDetail: {
    ...TYPOGRAPHY.caption,
    color: COLORS.text,
    marginTop: 2,
  },
  disclaimer: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    lineHeight: 17,
    color: "rgba(255,255,255,0.8)",
    textAlign: "center",
    marginTop: 18,
  },
  sessionHint: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: "rgba(255,255,255,0.86)",
    textAlign: "center",
    marginTop: 18,
    marginBottom: 8,
  },
  continueButton: {
    marginTop: 20,
  },
});
