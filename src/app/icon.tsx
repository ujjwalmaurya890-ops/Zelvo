import { ImageResponse } from "next/og";

export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 16,
          background: "linear-gradient(135deg, #5795FF 0%, #A99BFF 50%, #64DDB2 100%)",
          color: "#10131C",
          fontSize: 36,
          fontWeight: 800,
        }}
      >
        Z
      </div>
    ),
    { ...size }
  );
}
