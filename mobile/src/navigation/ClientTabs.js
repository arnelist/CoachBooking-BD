import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { Ionicons } from "@expo/vector-icons";
import ClientLocationsScreen from "../screens/ClientLocationsScreen";
import ClientTrainersScreen from "../screens/ClientTrainersScreen";
import ClientTrainerScreen from "../screens/ClientTrainerScreen";
import ClientReservationsScreen from "../screens/ClientReservationsScreen";
import { ClientProfileStack } from "./ProfileStack";
import ClientCheckoutScreen from "../screens/ClientCheckoutScreen";
import ClientPackagesScreen from "../screens/ClientPackagesScreen";
import ClientCheckInScreen from "../screens/ClientCheckInScreen";
import MessagesStack from "./MessagesStack";
import { useAuth } from "../context/AuthContext";
import { useConversations } from "../hooks/useConversations";
import { useNotifications } from "../hooks/useNotifications";
import { useTheme } from "../context/ThemeContext";
import ReviewScreen from "../screens/ReviewScreen";

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

const ICONS = {
    Book: "search-outline",
    Reservations: "calendar-outline",
    Messages: "chatbubbles-outline",
    Profile: "person-outline",
};

//location -> trainers -> trainer profile
function BookStack() {
    return (
        <Stack.Navigator>
            <Stack.Screen 
                name="Locations" 
                component={ClientLocationsScreen} 
            />
            <Stack.Screen 
                name="Trainers" 
                component={ClientTrainersScreen} 
                options={({ route }) => ({ title: route.params.locationName })}
            />
            <Stack.Screen
                name="Trainer"
                component={ClientTrainerScreen}
                options={({ route }) => ({ title: route.params.name })}
            />
            <Stack.Screen
                name="Checkout"
                component={ClientCheckoutScreen}
                options={{ title: "Confirm booking" }}
            />
            <Stack.Screen
                name="Packages"
                component={ClientPackagesScreen}
                options={{ title: "Session packages" }}
            />
        </Stack.Navigator>
    );
}

//reservations -> QR scanner
function ReservationsStack() {
    return (
        <Stack.Navigator>
            <Stack.Screen
                name="ReservationsList"
                component={ClientReservationsScreen}
                options={{ title: "Reservations" }}
            />
            <Stack.Screen
                name="CheckIn"
                component={ClientCheckInScreen}
                options={{ title: "Check-in" }}
            />
            <Stack.Screen
                name="Review"
                component={ReviewScreen}
                options={{ title: "Review" }}
            />
        </Stack.Navigator>
    )
}

export default function ClientTabs() {
    const { colors } = useTheme();
    const { user, profile } = useAuth();
    const { unreadTotal } = useConversations(user.uid, profile.role);
    const { unreadCount } = useNotifications(user.uid);

    return (
        <Tab.Navigator
            screenOptions={({ route }) => ({
                tabBarActiveTintColor: colors.primary,
                tabBarInactiveTintColor: colors.textFaint,
                tabBarIcon: ({ color, size }) => (
                    <Ionicons name={ICONS[route.name]} size={size} color={color} />
                ),
            })}
        >
            <Tab.Screen 
                name="Book" 
                component={BookStack} 
                options={{ headerShown: false }} 
            />
            <Tab.Screen
                name="Reservations"
                component={ReservationsStack}
                options={{ headerShown: false }}
            />
            <Tab.Screen
                name="Messages"
                component={MessagesStack}
                options={{ headerShown: false, tabBarBadge: unreadTotal > 0 ? unreadTotal : undefined }}
            />
            <Tab.Screen
                name="Profile"
                component={ClientProfileStack}
                options={{ headerShown: false, tabBarBadge: unreadCount > 0 ? unreadCount : undefined }}
            />
        </Tab.Navigator>
    );
}