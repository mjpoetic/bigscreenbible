import React from "react";
import {
  AbsoluteFill,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { COLORS, FONTS, SAFE_ZONE } from "../tokens";
import { AuroraCanvas } from "./AuroraCanvas";

export const BrandEndCard: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const logoSpring = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 120, mass: 0.9 },
  });

  const textSpring = spring({
    frame: Math.max(0, frame - 7),
    fps,
    config: { damping: 16, stiffness: 130, mass: 0.85 },
  });

  const ctaSpring = spring({
    frame: Math.max(0, frame - 14),
    fps,
    config: { damping: 16, stiffness: 135, mass: 0.85 },
  });

  const glowPulse = 0.85 + Math.sin(frame * 0.14) * 0.15;

  return (
    <AbsoluteFill>
      <AuroraCanvas variant="aurora" intensity={1.15} />

      {/* Centered strictly inside the TikTok + Reels Safe Box */}
      <div
        style={{
          position: "absolute",
          top: SAFE_ZONE.top,
          left: SAFE_ZONE.left,
          width: SAFE_ZONE.width,
          height: SAFE_ZONE.height,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 34,
          textAlign: "center",
        }}
      >
        {/* Glowing Gold Brand Mark */}
        <div
          style={{
            position: "relative",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            transform: `scale(${interpolate(logoSpring, [0, 1], [0.84, 1])})`,
            opacity: interpolate(frame, [0, 8], [0, 1], {
              extrapolateRight: "clamp",
            }),
          }}
        >
          <div
            style={{
              position: "absolute",
              width: 340,
              height: 220,
              borderRadius: "50%",
              background:
                "radial-gradient(circle, rgba(244, 201, 116, 0.36) 0%, rgba(216, 161, 68, 0.08) 52%, transparent 72%)",
              opacity: glowPulse,
              filter: "blur(14px)",
            }}
          />
          <Img
            src={staticFile("brand/brand-mark.png")}
            style={{
              position: "relative",
              width: 300,
              height: "auto",
              filter: "drop-shadow(0 12px 30px rgba(216, 161, 68, 0.35))",
            }}
          />
        </div>

        {/* Cinzel Wordmark + Official Tagline */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 14,
            transform: `translateY(${interpolate(textSpring, [0, 1], [24, 0])}px)`,
            opacity: interpolate(frame, [5, 14], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
          }}
        >
          <h1
            style={{
              margin: 0,
              fontFamily: FONTS.brand,
              fontSize: 72,
              lineHeight: 1.04,
              fontWeight: 900,
              letterSpacing: "0.04em",
              background:
                "linear-gradient(180deg, #ffe5a3 0%, #f4c974 48%, #c98a26 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              filter: "drop-shadow(0 6px 20px rgba(0, 0, 0, 0.45))",
            }}
          >
            BIG SCREEN
            <br />
            BIBLE
          </h1>

          <p
            style={{
              margin: 0,
              fontFamily: FONTS.scripture,
              fontSize: 38,
              fontWeight: 600,
              letterSpacing: "0.02em",
              color: COLORS.inkIvory,
            }}
          >
            Read. Study. Share.
          </p>
        </div>

        {/* CTA Pill + Live Store Badges */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 26,
            marginTop: 10,
            transform: `translateY(${interpolate(ctaSpring, [0, 1], [24, 0])}px)`,
            opacity: interpolate(frame, [12, 22], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
          }}
        >
          <div
            style={{
              padding: "18px 42px",
              borderRadius: 999,
              background:
                "linear-gradient(135deg, rgba(120, 217, 209, 0.22) 0%, rgba(216, 161, 68, 0.26) 100%)",
              border: "1.5px solid rgba(244, 201, 116, 0.55)",
              boxShadow: "0 16px 40px rgba(0, 0, 0, 0.42)",
              fontFamily: FONTS.ui,
              fontSize: 34,
              fontWeight: 700,
              letterSpacing: "0.01em",
              color: COLORS.inkLight,
            }}
          >
            bigscreenbible.com
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 24,
            }}
          >
            <Img
              src={staticFile("brand/app-store-download-badge.svg")}
              style={{ height: 74, width: "auto" }}
            />
            <Img
              src={staticFile("brand/google-play-download-badge.png")}
              style={{ height: 74, width: "auto" }}
            />
          </div>

          <span
            style={{
              fontFamily: FONTS.ui,
              fontSize: 25,
              fontWeight: 500,
              color: COLORS.mutedLight,
            }}
          >
            Try it free today — no ads, no clutter
          </span>
        </div>
      </div>
    </AbsoluteFill>
  );
};
