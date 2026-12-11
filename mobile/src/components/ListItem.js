import { useTheme } from "../context/ThemeContext";
import { useMemo } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { commonStyles } from "../theme/commonStyles";

//icon: name of an Ionicons icon shown before the text (menu items)
export default function ListItem({ title, subtitle, meta, onPress, left, icon }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    return (
        <Pressable
            onPress={onPress}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}
        >
            {left}
            {!!icon && <Ionicons name={icon} size={22} color={colors.textSecondary} style={styles.icon} />}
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
    ...commonStyles(c),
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
    icon: { width: 26, textAlign: "center" },
    text: { flex: 1, gap: 2 },
    title: { fontSize: 16, fontWeight: "600", color: c.text },
    meta: { fontWeight: "600", color: c.text },
});