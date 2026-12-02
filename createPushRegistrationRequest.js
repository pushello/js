/* Copyright 2013 - 2026 Waiterio LLC */

// Native bridge dispatch is not registration success. Product token callbacks
// resolve the request after provider registration and user binding finish.
export default function createPushRegistrationRequest({
  timeoutMs = 120000,
} = {}) {
  const pending = new Set()
  const resolve = succeeded => {
    for (const settle of [...pending]) settle(succeeded === true)
  }
  const wait = dispatch =>
    new Promise(requestResolve => {
      let timeout
      const settle = succeeded => {
        if (!pending.delete(settle)) return
        clearTimeout(timeout)
        requestResolve(succeeded === true)
      }
      pending.add(settle)
      timeout = setTimeout(() => settle(false), timeoutMs)
      try {
        if (dispatch() === false) settle(false)
      } catch {
        settle(false)
      }
    })
  return { resolve, wait }
}
