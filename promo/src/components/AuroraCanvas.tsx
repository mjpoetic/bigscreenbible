import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS } from "../tokens";

interface AuroraCanvasProps {
  variant?: "aurora" | "sunset" | "deep";
  intensity?: number;
}

export const AuroraCanvas: React.FC<AuroraCanvasProps> = ({
  variant = "aurora",
  intensity = 1,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;

  // Gentle drift mirroring Big Screen Bible's "Flowing Light" background motion
  const tealX = 16 + Math.sin(t * 0.55) * 6;
  const tealY = 18 + Math.cos(t * 0.45) * 5;
  const violetX = 82 + Math.cos(t * 0.5) * 6;
  const violetY = 14 + Math.sin(t * 0.6) * 6;
  const goldX = 50 + Math.sin(t * 0.4) * 5;
  const goldY = 76 + Math.cos(t * 0.35) * 4;

  const baseGradient =
    variant === "sunset"
      ? "linear-gradient(145deg, #1b0f24 0%, #2d1630 50%, #4b232a 100%)"
      : variant === "deep"
        ? "linear-gradient(145deg, #06131d 0%, #0d202e 50%, #15142b 100%)"
        : `linear-gradient(140deg, ${COLORS.auroraDeep} 0%, ${COLORS.auroraMid} 48%, ${COLORS.auroraViolet} 100%)`;

  const topLeftGlow =
    variant === "sunset"
      ? `rgba(241, 132, 91, ${0.28 * intensity})`
      : `rgba(68, 215, 187, ${0.3 * intensity})`;

  const topRightGlow =
    variant === "sunset"
      ? `rgba(216, 161, 68, ${0.24 * intensity})`
      : `rgba(171, 110, 255, ${0.32 * intensity})`;

  return (
    <AbsoluteFill
      style={{
        background: baseGradient,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `
            radial-gradient(circle at ${tealX}% ${tealY}%, ${topLeftGlow}, transparent 42%),
            radial-gradient(circle at ${violetX}% ${violetY}%, ${topRightGlow}, transparent 46%),
            radial-gradient(circle at ${goldX}% ${goldY}%, rgba(216, 161, 68, ${0.14 * intensity}), transparent 48%)
          `,
        }}
      />
      {/* Subtle top and bottom atmospheric vignette so captions always pop */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(180deg, rgba(4, 10, 18, 0.34) 0%, rgba(4, 10, 18, 0.04) 24%, rgba(4, 10, 18, 0.06) 72%, rgba(4, 10, 18, 0.48) 100%)",
        }}
      />
    </AbsoluteFill>
  );
};
