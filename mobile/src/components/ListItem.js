import { useTheme } from "../context/ThemeContext";
import { useMemo } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";

export default function ListItem({ title, subtitle, meta, onPress, left }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    return (
        <Pressable
            onPress={onPress}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}
        >
            {left}
            <View style={styles.text}>
                <Text style={styles.title}>{title}</Text>
                {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
            </View>
            {!!meta && <Text style={styles.meta}>{meta}</Text>}
            <Ionicons name="chevron-forward" size={20} color={colors.textFaint} />
        </Pressable>
    );
}

const makeStyles = (c) => StyleSheet.create({
    item: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        backgroundColor: c.surface,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: c.border,
        padding: 16,
    },
    pressed: { opacity: 0.6 },
    text: { flex: 1, gap: 2 },
    title: { fontSize: 16, fontWeight: "600", color: c.text },
    subtitle: { color: c.textMuted },
    meta: { fontWeight: "600", color: c.text },
});