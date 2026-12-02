import { useTheme } from "../context/ThemeContext";
import { useState, useMemo } from "react";
import { View, Text, Pressable, ActivityIndicator, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";

// options: [{ value, label, description? }]
export default function Select({
  label,
  placeholder = "Select...",
  options,
  value,
  onChange,
  loading = false,
  emptyText = "No options available",
}) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);

  function handleSelect(optionValue) {
    onChange(optionValue);
    setOpen(false);
  }

  return (
    <View style={styles.wrapper}>
      {!!label && <Text style={styles.label}>{label}</Text>}

      <Pressable
        style={[styles.field, open && styles.fieldOpen]}
        onPress={() => setOpen(!open)}
        disabled={loading}
      >
        {loading ? (
          <View style={styles.text}>
            <ActivityIndicator />
          </View>
        ) : (
          <View style={styles.text}>
            <Text style={selected ? styles.value : styles.placeholder} numberOfLines={1}>
              {selected ? selected.label : placeholder}
            </Text>
            {!!selected?.description && (
              <Text style={styles.description} numberOfLines={1}>
                {selected.description}
              </Text>
            )}
          </View>
        )}
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={20} color={colors.textMuted} />
      </Pressable>

      {open && (
        <View style={styles.list}>
          {options.length === 0 ? (
            <Text style={styles.empty}>{emptyText}</Text>
          ) : (
            options.map((option, index) => {
              const isSelected = option.value === value;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => handleSelect(option.value)}
                  style={[
                    styles.option,
                    index > 0 && styles.optionBorder,
                    isSelected && styles.optionSelected,
                  ]}
                >
                  <View style={styles.text}>
                    <Text style={[styles.value, isSelected && styles.valueSelected]}>
                      {option.label}
                    </Text>
                    {!!option.description && (
                      <Text style={styles.description}>{option.description}</Text>
                    )}
                  </View>
                  {isSelected && <Ionicons name="checkmark" size={20} color={colors.text} />}
                </Pressable>
              );
            })
          )}
        </View>
      )}
    </View>
  );
}

const makeStyles = (c) => StyleSheet.create({
  wrapper: { gap: 6 },
  label: { color: c.text, fontWeight: "600" },
  field: {
    color: c.text,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: c.borderStrong,
    borderRadius: 8,
    padding: 12,
    minHeight: 50,
  },
  fieldOpen: { borderColor: c.primary },
  text: { flex: 1, gap: 2 },
  value: { fontSize: 16, color: c.text },
  valueSelected: { color: c.text, fontWeight: "600" },
  placeholder: { fontSize: 16, color: c.textFaint },
  description: { fontSize: 13, color: c.textMuted },
  list: { borderWidth: 1, borderColor: c.borderStrong, borderRadius: 8, overflow: "hidden" },
  option: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12 },
  optionBorder: { borderTopWidth: 1, borderTopColor: c.border },
  optionSelected: { backgroundColor: c.surfaceAlt },
  empty: { padding: 12, color: c.textMuted },
});