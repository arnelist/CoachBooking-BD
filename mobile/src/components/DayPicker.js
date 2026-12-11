import { useTheme } from "../context/ThemeContext";
import { useMemo } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { commonStyles } from "../theme/commonStyles";

export default function DayPicker({ days, value, onChange }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    return (
        <View style={styles.days}>
            {days.map((d) => {
                const active = d.key === value;
                return (
                    <Pressable
                        key={d.key}
                        onPress={() => onChange(d.key)}
                        style={[styles.day, active && styles.dayActive]}
                    >
                        <Text style={[styles.dayWeek, active && styles.textOnDark]}>{d.weekday}</Text>
                        <Text style={[styles.dayNumber, active && styles.textOnDark]}>{d.day}</Text>
                        <Text style={[styles.dayMonth, active && styles.textOnDark]}>{d.month}</Text>
                    </Pressable>
                );
            })}
        </View>
    );
}

const makeStyles = (c) => StyleSheet.create({
    ...commonStyles(c),
    days: { flexDirection: "row", gap: 6 },
    day: {
        flex: 1,
        alignItems: "center",
        paddingVertical: 8,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: c.background,
    },
    dayActive: { backgroundColor: c.primary, borderColor: c.primary },
    dayWeek: { fontSize: 12, color: c.textMuted },
    dayNumber: { fontSize: 18, fontWeight: "700", color: c.text },
    dayMonth: { fontSize: 11, color: c.textMuted },
});