/* Copyright 2013 - 2026 Waiterio LLC */

export default async function clearUser({
  apiUrl,
  bindingAssertion,
  bindingId,
  bindingIssuedAt,
  deviceId,
  projectId,
  userId,
}) {
  let response = await fetch(
    `${apiUrl}/api/projects/${projectId}/devices/${deviceId}/user`,
    {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(bindingId ? { bindingId } : {}),
        ...(bindingAssertion ? { bindingAssertion } : {}),
        ...(bindingIssuedAt ? { bindingIssuedAt } : {}),
        userId,
      }),
    },
  )

  // The conditional clear contract is deliberately narrow. Pending logout
  // cleanup is retired only when Pushello confirms the mutation (204) or that
  // the device no longer exists (404).
  if (response.status !== 204 && response.status !== 404) {
    throw new Error(`clearUser failed: HTTP ${response.status}`)
  }
}
