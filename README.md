# @pushello/js

Register web browsers for push notifications with
[Pushello](https://www.pushello.com): subscribe the browser with Web Push,
put it on interests or link it to your user ids, and send to it from your
server with [`@pushello/node`](https://www.npmjs.com/package/@pushello/node)
or the REST API.

## Install

```bash
npm install @pushello/js
```

No dependencies. It uses the browser's own Push API, so it runs in Chrome,
Edge, Firefox and Safari, and in Safari on iPhone and iPad from iOS 16.4 for a
site added to the Home Screen.

## Register a browser

```js
import Pushello from '@pushello/js'

const pushello = new Pushello({ projectId: 'YOUR_PROJECT_ID' })

// Your service worker shows the notification it receives.
const serviceWorkerRegistration =
  await navigator.serviceWorker.register('/sw.js')

// Run this from a click: browsers ask for permission only then.
await pushello.registerWebPushDevice({ serviceWorkerRegistration })
await pushello.subscribe('news')
await pushello.setUser('user-42')
```

`registerWebPushDevice` reads your project's Web Push public key, asks for
permission, subscribes the browser and registers the subscription with your
project. No API key is involved: registration is called from the browser with
the project id, which is public by design. The device id is kept in
`localStorage`, so a returning visitor keeps their subscriptions.

A minimal service worker:

```js
self.addEventListener('push', event => {
  const { title, body } = event.data.json()
  event.waitUntil(self.registration.showNotification(title, { body }))
})
```

## Methods

| Method                                                 |                                                      |
| ------------------------------------------------------ | ---------------------------------------------------- |
| `registerWebPushDevice({ serviceWorkerRegistration })` | subscribe this browser and register it               |
| `registerDevice({ token, platform })`                  | register an APNs, FCM or WNS token from a hybrid app |
| `subscribe(interest)`, `unsubscribe(interest)`         | one interest                                         |
| `setInterests(interests)`                              | replace every interest                               |
| `setUser(userId)`, `clearUser(userId)`                 | link the device to your user id, or unlink it        |
| `setVerifiedUser(userId, assertion)`                   | link it with a proof your server signed              |
| `unregisterDevice()`                                   | remove the device                                    |

`new Pushello({ projectId, apiUrl })` takes `apiUrl` to point at another
Pushello API; it defaults to `https://api.pushello.com`.

See the [developer guide](https://www.pushello.com/developers/) for the REST
API, webhooks and sending.

## License

Apache-2.0
