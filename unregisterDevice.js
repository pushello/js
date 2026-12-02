/* Copyright 2013 - 2024 Waiterio LLC */

export default async function unregisterDevice({
  apiUrl,
  projectId,
  deviceId,
}) {
  let response = await fetch(
    `${apiUrl}/api/projects/${projectId}/devices/${deviceId}`,
    { method: 'DELETE' },
  )

  if (!response.ok && response.status !== 404) {
    throw new Error(`unregisterDevice failed: HTTP ${response.status}`)
  }
}
