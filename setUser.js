/* Copyright 2013 - 2024 Waiterio LLC */

export default async function setUser({ apiUrl, projectId, deviceId, userId }) {
  let response = await fetch(
    `${apiUrl}/api/projects/${projectId}/devices/${deviceId}/user`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    },
  )

  if (!response.ok) {
    throw new Error(`setUser failed: HTTP ${response.status}`)
  }
}
