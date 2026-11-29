import { ImageResponse } from "next/og";

// Placeholder app icon until there is real artwork: "LC" on a dark square, padded so it survives maskable crops.
export function generateImageMetadata() {
  return [192, 512].map((px) => ({ id: String(px), size: { width: px, height: px }, contentType: "image/png" }));
}

export default async function Icon({ id }: { id: Promise<string> }) {
  const px = Number(await id);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#171717",
          color: "#fafafa",
          fontSize: px * 0.38,
          fontWeight: 700,
          letterSpacing: -px * 0.01,
        }}
      >
        LC
      </div>
    ),
    { width: px, height: px },
  );
}
