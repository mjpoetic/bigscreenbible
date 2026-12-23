import React from "react";
import {
  AbsoluteFill,
  Img,
  OffthreadVideo,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { MediaSlot } from "../generated-media-manifest";
import { COLORS, FONTS, SAFE_ZONE } from "../tokens";
import { AuroraCanvas } from "./AuroraCanvas";

interface CaptureShowcaseProps {
  media: MediaSlot;
  secondaryMedia?: MediaSlot;
  secondarySwitchFrame?: number;
  eyebrow: string;
  headline: string;
  sublabel?: string;
  bgVariant?: "aurora" | "sunset" | "deep";
  /** Optional smooth pan/zoom profile when displaying a high-res static capture */
  motion?: "zoomIn" | "panUp" | "subtleTilt";
  /** Start offset (in frames) for video captures */
  videoStartFrom?: number;
}

export const CaptureShowcase: React.FC<CaptureShowcaseProps> = ({
  media,
  secondaryMedia = null,
  secondarySwitchFrame = 30,
  eyebrow,
  headline,
  sublabel,
  bgVariant = "aurora",
  motion = "zoomIn",
  videoStartFrom = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const enter = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 130, mass: 0.9 },
  });

  const captionOpacity = interpolate(frame, [0, 8], [0, 1], {
    extrapolateRight: "clamp",
  });
  const captionY = interpolate(enter, [0, 1], [28, 0]);

  const phoneScale = interpolate(enter, [0, 1], [0.94, 1]);
  const phoneY = interpolate(enter, [0, 1], [44, 0]);

  const progress = frame / Math.max(1, durationInFrames - 1);
  const innerScale =
    motion === "zoomIn"
      ? interpolate(progress, [0, 1], [1.0, 1.045])
      : motion === "panUp"
        ? interpolate(progress, [0, 1], [1.0, 1.025])
        : interpolate(progress, [0, 1], [1.0, 1.03]);
  const innerTranslateY =
    motion === "panUp" ? interpolate(progress, [0, 1], [0, -10]) : 0;

  const showSecondary = Boolean(secondaryMedia && frame >= secondarySwitchFrame);
  const activeMedia = showSecondary ? secondaryMedia : media;

  // Phone viewport dimensions strictly sized to live inside SAFE_ZONE (width 850, height 1220)
  // Upper caption takes ~215px, phone takes ~900px + generous breathing room above progress bar
  const phoneWidth = 506;
  const phoneHeight = 900;

  return (
    <AbsoluteFill>
      <AuroraCanvas variant={bgVariant} />

      {/* Strict TikTok + Reels Safe Box Container */}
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
          justifyContent: "space-between",
          paddingTop: 12,
          paddingBottom: 28,
          boxSizing: "border-box",
        }}
      >
        {/* Safe-zone Headline Block */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            gap: 12,
            opacity: captionOpacity,
            transform: `translateY(${captionY}px)`,
            maxWidth: SAFE_ZONE.width - 24,
          }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 10,
              padding: "10px 22px",
              borderRadius: 999,
              background: COLORS.glassFill,
              border: `1px solid ${COLORS.glassEdge}`,
              boxShadow: "0 10px 28px rgba(0, 0, 0, 0.28)",
            }}
          >
            <span
              style={{
                width: 9,
                height: 9,
                borderRadius: 999,
                background: COLORS.auroraMint,
                boxShadow: `0 0 12px ${COLORS.auroraMint}`,
              }}
            />
            <span
              style={{
                fontFamily: FONTS.ui,
                fontSize: 23,
                fontWeight: 600,
                letterSpacing: "0.09em",
                textTransform: "uppercase",
                color: COLORS.auroraMint,
              }}
            >
              {eyebrow}
            </span>
          </div>

          <h2
            style={{
              margin: 0,
              fontFamily: FONTS.ui,
              fontSize: 56,
              lineHeight: 1.08,
              fontWeight: 700,
              letterSpacing: "-0.02em",
              color: COLORS.inkLight,
              textShadow: "0 8px 28px rgba(0, 0, 0, 0.45)",
            }}
          >
            {headline}
          </h2>

          {sublabel ? (
            <p
              style={{
                margin: 0,
                fontFamily: FONTS.ui,
                fontSize: 27,
                lineHeight: 1.25,
                fontWeight: 500,
                color: COLORS.mutedLight,
              }}
            >
              {sublabel}
            </p>
          ) : null}
        </div>

        {/* Real UI Capture Framed in Liquid Glass Device Shell */}
        <div
          style={{
            position: "relative",
            width: phoneWidth,
            height: phoneHeight,
            borderRadius: 56,
            padding: 12,
            background:
              "linear-gradient(160deg, rgba(255,255,255,0.34) 0%, rgba(120,217,209,0.16) 45%, rgba(216,161,68,0.22) 100%)",
            boxShadow:
              "0 34px 80px rgba(2, 6, 18, 0.72), 0 0 48px rgba(68, 215, 187, 0.14)",
            transform: `translateY(${phoneY}px) scale(${phoneScale})`,
            boxSizing: "border-box",
          }}
        >
          <div
            style={{
              width: "100%",
              height: "100%",
              borderRadius: 45,
              overflow: "hidden",
              background: COLORS.auroraDeep,
              position: "relative",
            }}
          >
            {activeMedia ? (
              activeMedia.kind === "video" ? (
                <OffthreadVideo
                  src={staticFile(activeMedia.path)}
                  startFrom={videoStartFrom}
                  muted
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                  }}
                />
              ) : (
                <Img
                  src={staticFile(activeMedia.path)}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    transform: `scale(${innerScale}) translateY(${innerTranslateY}px)`,
                    transformOrigin: "center center",
                  }}
                />
              )
            ) : (
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 36,
                  textAlign: "center",
                  fontFamily: FONTS.ui,
                  fontSize: 28,
                  color: COLORS.mutedLight,
                }}
              >
                Drop capture in promo/assets/ui-captures/
              </div>
            )}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
