# Moontune for iPhone and iPad

Native SwiftUI version of Moontune. It signs in to your Moontune server (the same address you use in the
browser, like http://YOUR-SERVER-IP:4545) with your Navidrome login, and uses the server for everything:
playback, lyrics, requests to Lidarr and Spotify playlist imports.

## How it gets built
Every push to `main` runs `.github/workflows/build.yml` on a GitHub Mac. It generates the Xcode project
with XcodeGen, builds an unsigned app and publishes `Moontune.ipa` as a release (and as a run artifact).

## Install from a Windows PC with AltStore (free Apple ID)
1. On the PC, install iTunes and iCloud from apple.com (not the Microsoft Store versions), then AltServer
   from altstore.io. Start AltServer; it sits in the system tray.
2. Plug the iPhone in with a cable, unlock it and tap Trust. In iTunes, turn on "Sync with this iPhone over Wi-Fi".
3. AltServer tray icon > Install AltStore > pick your iPhone, sign in with your Apple ID.
4. On the iPhone: Settings > General > VPN & Device Management > trust your Apple ID.
   On iOS 16 or later also turn on Settings > Privacy & Security > Developer Mode and restart.
5. Download `Moontune.ipa` from the latest GitHub release onto the iPhone (Files app), open AltStore >
   My Apps > + and pick the .ipa. AltStore re-signs it with your Apple ID.
6. Free Apple IDs sign apps for 7 days. AltStore refreshes them automatically when the PC running
   AltServer is on the same Wi-Fi; otherwise tap Refresh All in AltStore before it expires.

The first time you open Moontune, iOS asks to find devices on your local network: tap Allow, or it can't
reach the server.
