/** Images a person may upload: what every browser shows, told by the file's first bytes, never by its name. */
const SIGNATURES = [
  { type: "image/jpeg", extension: "jpg", matches: (bytes: Uint8Array) => startsWith(bytes, [0xff, 0xd8, 0xff]) },
  { type: "image/png", extension: "png", matches: (bytes: Uint8Array) => startsWith(bytes, [0x89, 0x50, 0x4e, 0x47]) },
  {
    type: "image/webp",
    extension: "webp",
    // "RIFF", four bytes of size, "WEBP".
    matches: (bytes: Uint8Array) =>
      startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes.subarray(8), [0x57, 0x45, 0x42, 0x50]),
  },
] as const;

export const NOT_AN_IMAGE = "The file is not a JPEG, PNG or WebP image";

function startsWith(bytes: Uint8Array, prefix: readonly number[]): boolean {
  return prefix.every((value, index) => bytes[index] === value);
}

export interface ImageFile {
  type: string;
  extension: string;
  bytes: Uint8Array;
}

/** The upload as an image to store, or null when its bytes are not one. */
export async function readImageFile(file: Blob): Promise<ImageFile | null> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const signature = SIGNATURES.find((candidate) => candidate.matches(bytes));
  return signature ? { type: signature.type, extension: signature.extension, bytes } : null;
}
