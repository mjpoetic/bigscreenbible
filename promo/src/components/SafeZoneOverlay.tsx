import React from "react";
import { AbsoluteFill } from "remotion";
import { FONTS, SAFE_ZONE, VIDEO } from "../tokens";

export const SafeZoneOverlay: React.FC = () => {
  const dangerFill = "rgba(255, 59, 92, 0.24)";
  const dangerStroke = "rgba(255, 110, 136, 0.85)";
  const labelStyle: React.CSSProperties = {
    fontFamily: FONTS.ui,
    fontSize: 22,
    fontWeight: 700,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: "#ffd6de",
    textShadow: "0 2px 6px rgba(0,0,0,0.8)",
  };

  return (
    <AbsoluteFill style={{ pointerEvents: "none", zIndex: 999 }}>
      {/* Top danger zone (Reels camera/title + TikTok tabs) */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: VIDEO.width,
          height: SAFE_ZONE.top,
          background: dangerFill,
          borderBottom: `2px dashed ${dangerStroke}`,
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
          paddingBottom: 14,
        }}
      >
        <span style={labelStyle}>Top UI Clearance (260px)</span>
      </div>

      {/* Bottom danger zone (Captions, handle, audio bar, CTA button) */}
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          width: VIDEO.width,
          height: SAFE_ZONE.bottom,
          background: dangerFill,
          borderTop: `2px dashed ${dangerStroke}`,
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "center",
          paddingTop: 18,
        }}
      >
        <span style={labelStyle}>Bottom Captions & CTA Clearance (440px)</span>
      </div>

      {/* Right danger zone (Like / Comment / Save / Share column) */}
      <div
        style={{
          position: "absolute",
          top: SAFE_ZONE.top,
          right: 0,
          width: SAFE_ZONE.right,
          height: SAFE_ZONE.height,
          background: dangerFill,
          borderLeft: `2px dashed ${dangerStroke}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <span
          style={{
            ...labelStyle,
            writingMode: "vertical-rl",
            transform: "rotate(180deg)",
          }}
        >
          Right Icons (160px)
        </span>
      </div>

      {/* Left margin */}
      <div
        style={{
          position: "absolute",
          top: SAFE_ZONE.top,
          left: 0,
          width: SAFE_ZONE.left,
          height: SAFE_ZONE.height,
          background: "rgba(255, 196, 87, 0.16)",
          borderRight: "2px dashed rgba(255, 214, 130, 0.7)",
        }}
      />

      {/* Golden safe box border */}
      <div
        style={{
          position: "absolute",
          top: SAFE_ZONE.top,
          left: SAFE_ZONE.left,
          width: SAFE_ZONE.width,
          height: SAFE_ZONE.height,
          border: "3px solid rgba(120, 217, 209, 0.9)",
          boxSizing: "border-box",
        }}
      />
    </AbsoluteFill>
  );
};
