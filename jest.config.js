const rnPreset = require('@react-native/jest-preset');

module.exports = {
  preset: '@react-native/jest-preset',
  transform: {
    ...rnPreset.transform,
    '^.+\\.mjs$': 'babel-jest',
  },
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|react-native-blob-util|@react-native(-community)?|@react-navigation|lucide-react-native)/)',
  ],
};
