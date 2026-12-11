import { View, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";

const STAR_COLOR = "#f5a623";

//Icon of star n for a value: rounded to the nearest half, so 4.5 shows four and a half stars
function starIcon(n, value) {
    const half = Math.round(value * 2) / 2;
    if (n <= half) return "star";
    return n - 0.5 === half ? "star-half" : "star-outline";
}

//Five stars. With onChange the stars can be tapped, without it they only show the value
export default function Stars({ value, onChange, size = 18 }) {
    return (
        <View style={{ flexDirection: "row", gap: 2 }}>
            {[1, 2, 3, 4, 5].map((n) => {
                const star = <Ionicons name={starIcon(n, value)} size={size} color={STAR_COLOR} />;
                return onChange ? (
                    <Pressable key={n} onPress={() => onChange(n)} hitSlop={6}>{star}</Pressable>
                ) : (
                    <View key={n}>{star}</View>
                );
            })}
        </View>
    );
}
