module.exports = ({ config }) => {
  if (process.env.WINGMAN_APP_VARIANT !== 'research') return config;

  return {
    ...config,
    name: 'Wingman Research',
    scheme: 'wingman-research',
    ios: {
      ...config.ios,
      bundleIdentifier: 'com.agentwingman.app.research',
    },
    android: {
      ...config.android,
      package: 'com.agentwingman.app.research',
    },
    plugins: config.plugins.map((plugin) =>
      plugin === 'expo-dev-client'
        ? ['expo-dev-client', { addGeneratedScheme: false }]
        : plugin
    ),
  };
};
