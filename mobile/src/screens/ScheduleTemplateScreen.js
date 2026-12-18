import { useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, ScrollView, Switch, ActivityIndicator, Alert, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../services/firebase";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import Select from "../components/Select";
import { saveScheduleTemplate } from "../services/schedule";
import { getNextDays, minutesToTime, timeToMinutes, toDateKey } from "../utils/dates";
import { START_OPTIONS, DURATION_OPTIONS } from "../utils/slots";
import { authErrorMessage } from "../utils/authErrors";
import { isOnline, OFFLINE_MESSAGE } from "../utils/network";
import { commonStyles } from "../theme/commonStyles";
import { usePreventRemove } from "@react-navigation/native";

//Monday first (the server counts 0 = Sunday)
const WEEKDAYS = [
    { value: 1, label: "Mon" }, { value: 2, label: "Tue" }, { value: 3, label: "Wed" }, { value: 4, label: "Thu" },
    { value: 5, label: "Fri" }, { value: 6, label: "Sat" }, { value: 0, label: "Sun" },
];
const weekdayOrder = (d) => (d + 6) % 7;
const DAYS_OFF_AHEAD = 30;

//The trainer's weekly template: slots are created from it every night for the days that can be booked
export default function ScheduleTemplateScreen({ navigation }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { user } = useAuth();
    const [loaded, setLoaded] = useState(false);
    const [enabled, setEnabled] = useState(false);
    const [rules, setRules] = useState([]);
    const [daysOff, setDaysOff] = useState([]);
    const [weekday, setWeekday] = useState(1);
    const [startTime, setStartTime] = useState(null);
    const [duration, setDuration] = useState(60);
    const [dayOff, setDayOff] = useState(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [ruleError, setRuleError] = useState("");
    const [dirty, setDirty] = useState(false);

    usePreventRemove(dirty, ({ data }) => {
        Alert.alert("Discard changes?", "Your template changes are not saved.", [
            { text: "Keep editing", style: "cancel" },
            { text: "Discard", style: "destructive", onPress: () => navigation.dispatch(data.action) },
        ]);
    });

    const today = useMemo(() => toDateKey(new Date()), []);
    const dayOffOptions = useMemo(() => getNextDays(DAYS_OFF_AHEAD)
        .filter((d) => !daysOff.includes(d.key))
        .map((d) => ({ value: d.key, label: `${d.key} (${d.weekday})` })), [daysOff]);

    //The saved template is loaded once, then edited here until Save
    useEffect(() => {
        return onSnapshot(doc(db, "scheduleTemplates", user.uid), (snap) => {
            const t = snap.data();
            if (t) {
                setEnabled(t.enabled);
                setRules(t.rules);
                setDaysOff(t.daysOff.filter((d) => d >= today));
            }
            setLoaded(true);
        }, () => setLoaded(true));
    }, [user.uid, today]);

    const sortedRules = [...rules].sort((a, b) =>
        weekdayOrder(a.weekday) - weekdayOrder(b.weekday) || a.startTime.localeCompare(b.startTime));

    function addRule() {
        setRuleError("");
        if (!startTime) return setRuleError("Choose a start time.");
        const start = timeToMinutes(startTime);
        const end = start + duration;
        if (end >= 24 * 60) return setRuleError("The slot must end before midnight.");
        const clash = rules.some((r) => r.weekday === weekday
            && start < timeToMinutes(r.startTime) + r.duration && timeToMinutes(r.startTime) < end);
        if (clash) return setRuleError(`${startTime}–${minutesToTime(end)} overlaps another slot of this weekday.`);
        setRules([...rules, { weekday, startTime, duration }]);
        setDirty(true);
        setStartTime(null);
    }

    async function handleSave() {
        setError("");
        if (!(await isOnline())) return setError(OFFLINE_MESSAGE);
        setSaving(true);
        try {
            const created = await saveScheduleTemplate({ enabled, rules, daysOff });
            Alert.alert("Template saved", enabled ? `${created} new slots created for the next days.` : "Automatic slots are off.");
            setDirty(false);
        } catch (e) {
            setError(authErrorMessage(e));
        } finally {
            setSaving(false);
        }
    }

    if (!loaded) return <View style={styles.center}><ActivityIndicator /></View>;

    return (
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
            <View style={styles.card}>
                <View style={styles.row}>
                    <View style={styles.flex}>
                        <Text style={styles.title}>Create slots automatically</Text>
                        <Text style={styles.muted}>Every night, free slots are created for the next 7 days from the list below. Booked slots are never changed.</Text>
                    </View>
                    <Switch value={enabled} onValueChange={(v) => { setEnabled(v); setDirty(true); }} />
                </View>
            </View>

            <View style={styles.card}>
                <Text style={styles.title}>Add a slot to the week</Text>
                <View style={styles.chips}>
                    {WEEKDAYS.map((d) => (
                        <Pressable key={d.value} onPress={() => setWeekday(d.value)} style={[styles.chip, weekday === d.value && styles.chipActive]}>
                            <Text style={[styles.chipText, weekday === d.value && styles.chipTextActive]}>{d.label}</Text>
                        </Pressable>
                    ))}
                </View>
                <Select label="Start time" placeholder="Choose start time" options={START_OPTIONS} value={startTime} onChange={setStartTime} />
                <Select label="Duration" options={DURATION_OPTIONS} value={duration} onChange={setDuration} />
                <Pressable style={styles.outline} onPress={addRule}>
                    <Text style={styles.outlineText}>Add to template</Text>
                </Pressable>
                {!!ruleError && <Text style={styles.error}>{ruleError}</Text>}
            </View>

            <Text style={styles.title}>Weekly slots</Text>
            {sortedRules.length === 0 ? (
                <Text style={styles.muted}>No slots yet.</Text>
            ) : sortedRules.map((r) => (
                <View key={`${r.weekday}-${r.startTime}`} style={styles.item}>
                    <Text style={styles.itemText}>
                        {WEEKDAYS.find((d) => d.value === r.weekday).label}  {r.startTime}–{minutesToTime(timeToMinutes(r.startTime) + r.duration)}
                    </Text>
                    <Pressable hitSlop={10} onPress={() => { setRules(rules.filter((x) => x !== r)); setDirty(true); }} >
                        <Ionicons name="trash-outline" size={20} color={colors.danger} />
                    </Pressable>
                </View>
            ))}

            <View style={styles.card}>
                <Text style={styles.title}>Days off</Text>
                <Text style={styles.muted}>No slots are created on these days and the free ones are removed. To skip a single slot, mark its day off: a deleted slot is created again at night.</Text>
                <Select label="Add a day off" placeholder="Choose a date" options={dayOffOptions} value={dayOff}
                    onChange={(v) => { setDaysOff([...daysOff, v].sort()); setDayOff(null); setDirty(true); }} />
                <View style={styles.dayOffs}>
                    {daysOff.map((d) => (
                        <Pressable key={d} onPress={() => {setDaysOff(daysOff.filter((x) => x !== d)); setDirty(true); }} style={styles.dayOff}>
                            <Text style={styles.chipText}>{d}</Text>
                            <Ionicons name="close" size={14} color={colors.textMuted} />
                        </Pressable>
                    ))}
                </View>
            </View>

            {!!error && <Text style={styles.error}>{error}</Text>}
            <Pressable style={[styles.button, saving && styles.disabled]} onPress={handleSave} disabled={saving}>
                {saving ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.buttonText}>Save template</Text>}
            </Pressable>
        </ScrollView>
    );
}

const makeStyles = (c) => StyleSheet.create({
    ...commonStyles(c),
    container: { padding: 16, gap: 12 },
    center: { flex: 1, alignItems: "center", justifyContent: "center" },
    flex: { flex: 1, gap: 2 },
    row: { flexDirection: "row", alignItems: "center", gap: 12 },
    card: { backgroundColor: c.surface, borderRadius: 10, borderWidth: 1, borderColor: c.border, padding: 16, gap: 12 },
    muted: { color: c.textMuted, fontSize: 13 },
    chips: { flexDirection: "row", gap: 6 },
    chip: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: c.borderStrong, backgroundColor: c.surface },
    chipActive: { backgroundColor: c.primary, borderColor: c.primary },
    chipText: { color: c.text, fontWeight: "600" },
    chipTextActive: { color: c.onPrimary },
    dayOff: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, backgroundColor: c.surfaceAlt },
    dayOffs: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    item: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: c.surface, borderRadius: 8, borderWidth: 1, borderColor: c.border, padding: 12 },
    itemText: { color: c.text, fontSize: 16, fontWeight: "600" },
    outline: { borderWidth: 1, borderColor: c.borderStrong, borderRadius: 8, padding: 12, alignItems: "center" },
    outlineText: { color: c.text, fontWeight: "600" },
    disabled: { opacity: 0.6 },
});
