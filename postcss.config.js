const path = require('path');

/** Next infers this Expo repo as the workspace root, so it loads PostCSS from here. */
module.exports = {
  plugins: {
    [path.join(__dirname, 'web/node_modules/@tailwindcss/postcss')]: {},
  },
};
