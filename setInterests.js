/* Copyright 2013 - 2024 Waiterio LLC */

export default async function setInterests({
  apiUrl,
  projectId,
  deviceId,
  interests,
}) {
  if (!Array.isArray(interests)) {
    throw new Error('interests must be an array')
  }

  let response = await fetch(
    `${apiUrl}/api/projects/${projectId}/devices/${deviceId}/interests`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ interests }),
    },
  )

  if (!response.ok) {
    throw new Error(`setInterests failed: HTTP ${response.status}`)
  }
}
