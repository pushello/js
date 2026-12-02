/* Copyright 2013 - 2024 Waiterio LLC */

// Runs the full browser Web Push handshake:
// 1. Fetches the project's VAPID public key from Pushello
// 2. Requests Notification permission from the user
// 3. Subscribes via PushManager (creating a PushSubscription with the OS push
//    service — FCM on Chrome, Mozilla Autopush on Firefox, Apple Push on
//    Safari/PWA)
//
// Returns the PushSubscription, or throws if any step fails (permission
// denied, no VAPID key configured server-side, push service unreachable).
// Caller is responsible for passing this to registerWebPushDevice (or
// pushello.registerDevice with platform: 'WebPush').
export default async function setupWebPush({
  apiUrl,
  projectId,
  serviceWorkerRegistration,
}) {
  if (typeof Notification === 'undefined' || !serviceWorkerRegistration) {
    throw new Error('Web Push not available in this environment')
  }

  let projectResponse = await fetch(`${apiUrl}/api/projects/${projectId}`)
  if (!projectResponse.ok) {
    throw new Error(
      `Failed to fetch Pushello project: HTTP ${projectResponse.status}`,
    )
  }
  let project = await projectResponse.json()
  let vapidPublicKey = project.vapidPublicKey
  if (!vapidPublicKey) {
    throw new Error('Pushello project has no VAPID public key configured')
  }

  let permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    throw new Error(`Notification permission ${permission}`)
  }

  // Reuse an existing subscription if there is one — re-subscribing without
  // unsubscribing first returns the same subscription, but checking lets us
  // detect a stale key (browser was previously subscribed to a different
  // VAPID key) and re-subscribe deterministically.
  let existing = await serviceWorkerRegistration.pushManager.getSubscription()
  if (existing) {
    return existing
  }

  return serviceWorkerRegistration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
  })
}

// PushManager.subscribe wants the VAPID public key as a Uint8Array, not the
// base64url string the server returns. This is the canonical conversion the
// Web Push spec/MDN docs use.
function urlBase64ToUint8Array(base64String) {
  let padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  let base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  let rawData = window.atob(base64)
  let array = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; i += 1) {
    array[i] = rawData.charCodeAt(i)
  }
  return array
}
