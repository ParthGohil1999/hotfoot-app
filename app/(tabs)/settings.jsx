import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  Linking,
  Alert,
} from "react-native";
import React from "react";
import { useRouter } from "expo-router";
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import {
  ChevronRight,
  User,
  Map,
  LogOut,
  Siren,
  Handshake,
  Wrench,
  ArrowLeft,
} from "lucide-react-native";
import { useAuth } from "@clerk/clerk-expo";
import useUserStore from "../store/userZustandStore";

const Settings = () => {
  const router = useRouter();
  const { signOut } = useAuth();

  const handleTravelPreferences = () => {
    router.push({
      pathname: "/preferences/travelPreferences",
      params: {
        returnPath: "/(tabs)/settings",
      },
    });
  };

  const handlePersonalInfo = () => {
    router.push({
      pathname: "/preferences/personalTouch",
      params: {
        returnPath: "/(tabs)/settings",
      },
    });
  };

  const handleAccountManagement = () => {
    router.push({
      pathname: "/preferences/accountManagement",
      params: {
        returnPath: "/(tabs)/settings",
      },
    });
  };

  const handleLogout = async () => {
    Alert.alert(
      "Logout",
      "Are you sure you want to logout?",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Logout",
          style: "destructive",
          onPress: async () => {
            try {
              console.log("Logging out...");
              await signOut();
              useUserStore.getState().clearUserData();
              console.log("User logged out successfully");
              router.replace("/auth");
            } catch (err) {
              console.error("Failed to log out:", err);
              Alert.alert("Error", "Failed to log out. Please try again.");
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <LinearGradient
        colors={["#0A0A0A", "#1A1A1A", "#0A0A0A"]}
        style={StyleSheet.absoluteFill}
      />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <ArrowLeft size={20} color="#FFFFFF" strokeWidth={2} />
        </TouchableOpacity>

        <Text style={styles.headerTitle}>Settings</Text>

        <View style={styles.placeholder} />
      </View>

      <View style={styles.content}>
        {/* Account Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Account</Text>

          {/* <TouchableOpacity
            style={styles.menuItem}
            onPress={handlePersonalInfo}
            activeOpacity={0.7}
            >
            <View style={styles.menuItemLeft}>
              <View style={styles.iconContainer}>
                <User size={20} color="#FFFFFF" strokeWidth={2} />
              </View>
              <Text style={styles.menuItemText}>Personal Info</Text>
            </View>
            <ChevronRight size={18} color="#666666" strokeWidth={2} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={handleTravelPreferences}
            activeOpacity={0.7}
            >
            <View style={styles.menuItemLeft}>
              <View style={styles.iconContainer}>
                <Map size={20} color="#FFFFFF" strokeWidth={2} />
              </View>
              <Text style={styles.menuItemText}>Travel Preferences</Text>
            </View>
            <ChevronRight size={18} color="#666666" strokeWidth={2} />
          </TouchableOpacity> */}

          <TouchableOpacity
            style={styles.menuItem}
            onPress={handleAccountManagement}
            activeOpacity={0.7}
          >
            <View style={styles.menuItemLeft}>
              <View style={styles.iconContainer}>
                <Wrench size={20} color="#FFFFFF" strokeWidth={2} />
              </View>
              <Text style={styles.menuItemText}>Account Management</Text>
            </View>
            <ChevronRight size={18} color="#666666" strokeWidth={2} />
          </TouchableOpacity>
        </View>

        {/* Legal Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Legal</Text>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() =>
              Linking.openURL("https://www.hotfoot.ai/terms-of-service")
            }
            activeOpacity={0.7}
          >
            <View style={styles.menuItemLeft}>
              <View style={styles.iconContainer}>
                <Handshake size={20} color="#FFFFFF" strokeWidth={2} />
              </View>
              <Text style={styles.menuItemText}>Terms of Service</Text>
            </View>
            <ChevronRight size={18} color="#666666" strokeWidth={2} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() =>
              Linking.openURL("https://www.hotfoot.ai/privacy-policy")
            }
            activeOpacity={0.7}
          >
            <View style={styles.menuItemLeft}>
              <View style={styles.iconContainer}>
                <Siren size={20} color="#FFFFFF" strokeWidth={2} />
              </View>
              <Text style={styles.menuItemText}>Privacy Policy</Text>
            </View>
            <ChevronRight size={18} color="#666666" strokeWidth={2} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Logout Button */}
      <View style={styles.logoutContainer}>
        <TouchableOpacity
          style={styles.logoutButton}
          onPress={handleLogout}
          activeOpacity={0.7}
        >
          <View style={styles.logoutIconContainer}>
            <LogOut size={20} color="#EF4444" strokeWidth={2} />
          </View>
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </View>

      <StatusBar style="light" />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0A0A0A",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    justifyContent: "center",
    alignItems: "center",
  },
  headerTitle: {
    fontFamily: "Inter-Bold",
    fontSize: 20,
    color: "#FFFFFF",
    flex: 1,
    textAlign: "center",
    marginHorizontal: 16,
  },
  placeholder: {
    width: 40,
  },
  content: {
    flex: 1,
    paddingHorizontal: 20,
  },
  section: {
    marginBottom: 32,
  },
  sectionTitle: {
    fontFamily: "Inter-SemiBold",
    fontSize: 16,
    color: "#FFFFFF",
    marginBottom: 16,
    marginLeft: 4,
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 16,
    paddingHorizontal: 16,
    marginBottom: 8,
    borderRadius: 12,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  menuItemLeft: {
    flexDirection: "row",
    alignItems: "center",
  },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  menuItemText: {
    fontFamily: "Inter-Medium",
    fontSize: 16,
    color: "#FFFFFF",
  },
  logoutContainer: {
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  logoutButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 16,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: "rgba(239, 68, 68, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(239, 68, 68, 0.2)",
  },
  logoutIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(239, 68, 68, 0.2)",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  logoutText: {
    fontFamily: "Inter-SemiBold",
    fontSize: 16,
    color: "#EF4444",
  },
});

export default Settings;