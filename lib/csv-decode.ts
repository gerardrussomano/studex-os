/** Bank and Excel exports are UTF-8 or Windows-1252; a failed UTF-8 decode means the latter. */
export function decodeCsv(data: ArrayBuffer | Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    return new TextDecoder("windows-1252").decode(data);
  }
}
