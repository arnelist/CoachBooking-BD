import { useMemo } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../context/ThemeContext";

const OPTIONS = [
    { value: "system", label: "System", icon: "phone-portrait-outline" },
    { value: "light", label: "Light", icon: "sunny-outline" },
    { value: "dark", label: "Dark", icon: "moon-outline" },
];

//Segmented control: Light / Dark / System, saved on the device
export default function ThemeSelector() {
    const { colors, mode, setMode } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);

    return (
        <View style={styles.wrapper}>
            <View style={styles.track}>
                {OPTIONS.map((option) => {
                    const active = mode === option.value;
                    return (
                        <Pressable
                            key={option.value}
                            style={[styles.segment, active && styles.segmentActive]}
                            onPress={() => setMode(option.value)}
                        >
                            <Ionicons name={option.icon} size={16} color={active ? colors.text : colors.textMuted} />
                            <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{option.label}</Text>
                        </Pressable>
                    );
                })}
            </View>
        </View>
    );
}

const makeStyles = (c) => StyleSheet.create({
    wrapper: { gap: 6 },
    track: {
        flexDirection: "row",
        padding: 3,
        borderRadius: 12,
        backgroundColor: c.surfaceAlt,
        borderWidth: 1,
        borderColor: c.border,
    },
    segment: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        paddingVertical: 9,
        borderRadius: 9,
    },
    segmentActive: {
        backgroundColor: c.surface,
        borderWidth: 1,
        borderColor: c.borderStrong,
    },
    segmentText: { fontWeight: "600", color: c.textMuted },
    segmentTextActive: { color: c.text },
});
