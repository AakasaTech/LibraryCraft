import { ImageResponse } from "next/og";

export const alt = "LibraryCraft: catalogue your home library";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OgImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 80, background: "#171717", color: "#fafafa" }}>
        <div style={{ fontSize: 96, fontWeight: 700 }}>LibraryCraft</div>
        <div style={{ fontSize: 44, marginTop: 24, color: "#d4d4d4" }}>Scan ISBNs. Organise shelves. Track lending.</div>
      </div>
    ),
    size,
  );
}
