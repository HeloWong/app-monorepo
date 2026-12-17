// Standalone Windows Demo Release config (portable win-unpacked directory)
const path = require('path');

const winConfig = require('./electron-builder-win.config');

const demoExtraResources = [
  ...(winConfig.win?.extraResources || []),
  {
    from: 'native-modules/ymvein-auth-helper/ymvein-auth-helper.exe',
    to: 'bin/ymvein/ymvein-auth-helper.exe',
  },
];

module.exports = {
  ...winConfig,
  // Reuse the already-installed local Electron binary (no re-download).
  electronDist: path.resolve(__dirname, '../../node_modules/electron/dist'),
  // Skip native BLE noble verification in demo-mock builds (WinUSB + Mock Hardware).
  afterPack: undefined,
  afterSign: undefined,
  // Disable code signing for local demo release packages.
  forceCodeSigning: false,
  win: {
    ...winConfig.win,
    signAndEditExecutable: false,
    extraResources: demoExtraResources,
    target: [{ target: 'dir', arch: ['x64'] }],
  },
};
