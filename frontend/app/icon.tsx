import { ImageResponse } from "next/og";

export const size = { width: 32, height: 32 };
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
          background: "#07090d",
          borderRadius: 7,
        }}
      >
        <svg width="24" height="24" viewBox="0 0 32 32" fill="none">
          <path
            d="M16 2.5 4.5 6.8v8.4c0 7 4.9 12.4 11.5 14.3 6.6-1.9 11.5-7.3 11.5-14.3V6.8L16 2.5Z"
            stroke="#2ee6c3"
            strokeWidth="2.4"
            strokeLinejoin="round"
            fill="rgba(46,230,195,0.12)"
          />
          <circle cx="16" cy="16" r="6.5" stroke="rgba(46,230,195,0.55)" strokeWidth="1.4" />
          <circle cx="19.6" cy="12.6" r="2.2" fill="#f4476b" />
        </svg>
      </div>
    ),
    { ...size }
  );
}
