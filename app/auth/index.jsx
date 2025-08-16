import {
  View,
  Text,
  SafeAreaView,
  Image,
  StyleSheet,
  TouchableOpacity,
  Alert,
  Platform,
  Linking,
} from "react-native";
import React, { useCallback, useEffect } from "react";
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from "expo-web-browser";
import * as AuthSession from "expo-auth-session";
import { useSSO } from "@clerk/clerk-expo";
import { useRouter } from "expo-router";

export const useWarmUpBrowser = () => {
  useEffect(() => {
    void WebBrowser.warmUpAsync();
    return () => {
      void WebBrowser.coolDownAsync();
    };
  }, []);
};

WebBrowser.maybeCompleteAuthSession();

const LoginScreen = () => {
  useWarmUpBrowser();
  const router = useRouter();
  const { startSSOFlow } = useSSO();

  const handleAuth = useCallback(
    async (strategy) => {
      try {
        const { createdSessionId, setActive } = await startSSOFlow({
          strategy,
          redirectUrl: AuthSession.makeRedirectUri(),
        });

        if (createdSessionId && setActive) {
          setActive({ session: createdSessionId });
          router.push({
            pathname: "/preferences/downloadModelsScreen",
            params: {
              flow: "onboarding",
              returnPath: null,
            },
          });
        } else {
          Alert.alert(
            "Authentication Failed",
            "Could not sign in. Please try again."
          );
        }
      } catch (err) {
        console.error(`Error in ${strategy}:`, JSON.stringify(err, null, 2));
        Alert.alert(
          "Authentication Error",
          "An error occurred during sign-in. Please try again."
        );
      }
    },
    [router, startSSOFlow]
  );

  const onPressGoogle = useCallback(
    () => handleAuth("oauth_google"),
    [handleAuth]
  );
  const onPressApple = useCallback(
    () => handleAuth("oauth_apple"),
    [handleAuth]
  );
  const onPressMicrosoft = useCallback(
    () => handleAuth("oauth_microsoft"),
    [handleAuth]
  );
  const onPressSlack = useCallback(
    () => handleAuth("oauth_slack"),
    [handleAuth]
  );

  return (
    <SafeAreaView style={styles.container}>
      <LinearGradient
        colors={["#0A0A0A", "#1A1A1A", "#0A0A0A"]}
        style={StyleSheet.absoluteFill}
      />
      
      <View style={styles.content}>
        <View style={styles.logoContainer}>
          <View style={styles.logoWrapper}>
            <Image
              style={styles.image}
              source={require("../../assets/images/adaptive-icon-white.png")}
            />
          </View>
          <Text style={styles.companyName}>Hotfoot AI</Text>
        </View>

        <View style={styles.headerContainer}>
          <Text style={styles.title}>Let's Get Started!</Text>
          <Text style={styles.subtitle}>Your Passport to Adventure Awaits</Text>
        </View>

        <View style={styles.buttonsContainer}>
          <TouchableOpacity 
            style={styles.button} 
            onPress={onPressGoogle}
            activeOpacity={0.8}
          >
            <Image
              source={require("../../assets/images/google-icon.png")}
              style={styles.icon}
            />
            <Text style={styles.buttonText}>Continue with Google</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={styles.button} 
            onPress={onPressApple}
            activeOpacity={0.8}
          >
            <Image
              source={require("../../assets/images/apple-icon.png")}
              style={styles.icon}
            />
            <Text style={styles.buttonText}>Continue with Apple</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={styles.button} 
            onPress={onPressMicrosoft}
            activeOpacity={0.8}
          >
            <Image
              source={require("../../assets/images/microsoft-icon.png")}
              style={styles.icon}
            />
            <Text style={styles.buttonText}>Continue with Microsoft</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={styles.button} 
            onPress={onPressSlack}
            activeOpacity={0.8}
          >
            <Image
              source={require("../../assets/images/slack-icon.png")}
              style={styles.icon}
            />
            <Text style={styles.buttonText}>Continue with Slack</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.footer}>
        <TouchableOpacity 
          onPress={() => Linking.openURL("https://www.hotfoot.ai/privacy-policy")}
          activeOpacity={0.7}
        >
          <Text style={styles.footerText}>Privacy Policy</Text>
        </TouchableOpacity>
        <Text style={styles.footerSeparator}>•</Text>
        <TouchableOpacity 
          onPress={() => Linking.openURL("https://www.hotfoot.ai/terms-of-service")}
          activeOpacity={0.7}
        >
          <Text style={styles.footerText}>Terms of Service</Text>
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
  content: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  logoContainer: {
    alignItems: "center",
    marginBottom: 40,
  },
  logoWrapper: {
    width: 80,
    height: 80,
    borderRadius: 70,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 20,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  image: {
    height: 80,
    width: 80,
  },
  companyName: {
    fontFamily: "Inter-Bold",
    fontSize: 25,
    fontWeight: "700",
    color: "#FFFFFF",
    letterSpacing: 0.5,
  },
  headerContainer: {
    alignItems: "center",
    marginBottom: 50,
  },
  title: {
    fontFamily: "Inter-SemiBold",
    fontSize: 22,
    color: "#FFFFFF",
    fontWeight: "600",
    marginBottom: 8,
    textAlign: "center",
  },
  subtitle: {
    fontFamily: "Inter-Regular",
    fontSize: 14,
    color: "#999999",
    fontWeight: "400",
    textAlign: "center",
    lineHeight: 22,
  },
  buttonsContainer: {
    width: "100%",
    maxWidth: 350,
  },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderColor: "rgba(255, 255, 255, 0.12)",
    borderWidth: 1,
    borderRadius: 16,
    paddingVertical: 18,
    paddingHorizontal: 20,
    marginVertical: 8,
    position: "relative",
  },
  icon: {
    width: 24,
    height: 24,
    position: "absolute",
    left: 20,
  },
  buttonText: {
    fontFamily: "Inter-SemiBold",
    fontSize: 16,
    color: "#FFFFFF",
    fontWeight: "600",
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingBottom: Platform.OS === "ios" ? 34 : 20,
    paddingTop: 20,
    paddingHorizontal: 20,
  },
  footerText: {
    fontFamily: "Inter-Regular",
    fontSize: 14,
    color: "#666666",
  },
  footerSeparator: {
    fontFamily: "Inter-Regular",
    fontSize: 14,
    color: "#666666",
    marginHorizontal: 12,
  },
});

export default LoginScreen;