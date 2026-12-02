import { useTheme } from "../context/ThemeContext";
import { useMemo } from "react";
import { View, Text, StyleSheet } from "react-native";

export default function StepProgress({ steps, current }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={{ marginBottom: 8 }}>
      <View style={styles.bars}>
        {steps.map((_, i) => (
          <View key={i} style={[styles.bar, i <= current && styles.barActive]} />
        ))}
      </View>
      <Text style={styles.caption}>
        Step {current + 1} of {steps.length}: {steps[current]}
      </Text>
    </View>
  );
}

const makeStyles = (c) => StyleSheet.create({
  bars: { flexDirection: "row", gap: 6 },
  bar: { flex: 1, height: 6, borderRadius: 3, backgroundColor: c.border },
  barActive: { backgroundColor: c.primary },
  caption: { marginTop: 8, color: c.textMuted },
});