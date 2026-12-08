import { createNativeStackNavigator } from "@react-navigation/native-stack";
import ClientProfileScreen from "../screens/ClientProfileScreen";
import TrainerProfileScreen from "../screens/TrainerProfileScreen";
import SettingsScreen from "../screens/SettingsScreen";
import NotificationsScreen from "../screens/NotificationsScreen";
import TrainerEditProfileScreen from "../screens/TrainerEditProfileScreen";
import ClientMyPackagesScreen from "../screens/ClientMyPackagesScreen";
import HelpScreen from "../screens/HelpScreen";
import NewTicketScreen from "../screens/NewTicketScreen";
import TicketScreen from "../screens/TicketScreen";
import TrainerReviewsScreen from "../screens/TrainerReviewsScreen";

const Stack = createNativeStackNavigator();

//Profile tab: profile -> notifications, settings
function createProfileStack(ProfileScreen, EditScreen, PackagesScreen, ReviewsScreen) {
    return function ProfileStack() {
        return (
            <Stack.Navigator>
                <Stack.Screen name="ProfileHome" component={ProfileScreen} options={{ title: "Profile" }} />
                <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: "Settings" }} />
                <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ title: "Notifications" }} />
                <Stack.Screen name="Help" component={HelpScreen} options={{ title: "Help" }} />
                <Stack.Screen name="NewTicket" component={NewTicketScreen} options={{ title: "New ticket" }} />
                <Stack.Screen name="Ticket" component={TicketScreen} options={{ title: "Ticket" }} />
                {EditScreen && (
                    <Stack.Screen name="EditProfile" component={EditScreen} options={{ title: "Edit Profile" }} />
                )}
                {PackagesScreen && (
                    <Stack.Screen name="MyPackages" component={PackagesScreen} options={{ title: "My packages" }} />
                )}
                {ReviewsScreen && (
                    <Stack.Screen name="MyReviews" component={ReviewsScreen} options={{ title: "My reviews" }} />
                )}
            </Stack.Navigator>
        );
    };
}

export const ClientProfileStack = createProfileStack(ClientProfileScreen, undefined, ClientMyPackagesScreen);
export const TrainerProfileStack = createProfileStack(TrainerProfileScreen, TrainerEditProfileScreen, undefined, TrainerReviewsScreen);