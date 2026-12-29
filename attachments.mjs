// Each request stays below the API's 3 MiB JSON limit, including base64 overhead.
const chunkSize = 1536 * 1024;
export async function uploadParts(bytes, upload) {
  const keys = [];
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const part = bytes.subarray(offset, offset + chunkSize);
    let data = "";
    for (let i = 0; i < part.length; i += 32768)
      data += String.fromCharCode(...part.subarray(i, i + 32768));
    keys.push(await upload(btoa(data), "part"));
  }
  return keys;
}

export async function loadParts(keys, read) {
  if (!Array.isArray(keys) || !keys.length || keys.length > 64)
    throw Error("Некорректное вложение");
  const parts = [];
  for (const key of keys) {
    const { data } = await read(key);
    if (!data) throw Error("Файл недоступен");
    parts.push(Uint8Array.from(atob(data), c => c.charCodeAt(0)));
  }
  return parts;
}
