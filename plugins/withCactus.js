const { withDangerousMod, withMainApplication } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    const from = path.join(src, name);
    const to = path.join(dest, name);
    if (fs.statSync(from).isDirectory()) copyDir(from, to);
    else fs.copyFileSync(from, to);
  }
}

function withCactusAndroid(config) {
  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const root = cfg.modRequest.projectRoot;
      const dest = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main/java/com/cactus');
      copyDir(path.join(root, 'src/modules/cactus/android'), path.join(dest, 'reactnative'));
      copyDir(path.join(root, 'src/modules/kotlin'), dest);
      return cfg;
    },
  ]);
  config = withMainApplication(config, (cfg) => {
    if (typeof cfg.modResults.contents === 'string' && !cfg.modResults.contents.includes('CactusPackage')) {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        /PackageList\(this\)\.packages\.apply \{/,
        `PackageList(this).packages.apply {
            add(com.cactus.reactnative.CactusPackage())`,
      );
    }
    return cfg;
  });
  return config;
}

function withCactusApple(config) {
  return withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const root = cfg.modRequest.projectRoot;
      const dest = path.join(cfg.modRequest.platformProjectRoot, 'Cactus');
      copyDir(path.join(root, 'src/modules/cactus/apple'), dest);
      copyDir(path.join(root, 'src/modules/swift'), path.join(dest, 'swift'));
      fs.writeFileSync(
        path.join(dest, 'README.md'),
        'Copied Cactus v2.0.1 RN + Swift bindings. Run `cactus build --apple` and link libcactus into this Xcode target.\n',
      );
      return cfg;
    },
  ]);
}

module.exports = function withCactus(config) {
  config = withCactusAndroid(config);
  config = withCactusApple(config);
  return config;
};
