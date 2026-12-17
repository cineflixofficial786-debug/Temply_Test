# Unit 19 — native notifications

## Goal

Add an explicit native notification opt-in, register and revoke the device with the shared API, and open a received message only after current inbox authorization.

## Design and implementation

Use Expo Notifications on Android and iOS. Configure the inbox channel, request permissions in Settings after the user acts, store device registration metadata in SecureStore, and update it on token changes. Revoke the API registration when user consent is removed. Open the native reader only for a valid notification payload and authorized active inbox. Foreground notification content stays generic.

## Dependencies and verification

- Unit 17 native client and Unit 18 device and dispatch endpoints.
- Verify types, plugin configuration, and independent Android/iOS exports.
- Provider delivery, denial, terminated-app launch and real device taps require an authorized Expo project, APNs/FCM credentials and physical devices. Record those gates without substituting local fixtures for remote delivery.
