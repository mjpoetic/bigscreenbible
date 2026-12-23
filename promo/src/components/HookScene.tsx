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

interface HookSceneProps {
  broll: MediaSlot;
}

export const HookScene: React.FC<HookSceneProps> = ({ broll }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const titleSpring = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 150, mass: 0.8 },
  });

  // Clean gold-teal clarity wipe near the end of the hook (frames 62–82)
  const wipeProgress = interpolate(frame, [60, durationInFrames - 4], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Subtle jitter on the "cluttered screen" mockup to dramatize distraction
  const clutterDrift = Math.sin(frame * 0.22) * 4;

  return (
    <AbsoluteFill>
      {broll ? (
        <>
          {broll.kind === "video" ? (
            <OffthreadVideo
              src={staticFile(broll.path)}
              muted
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : (
            <Img
              src={staticFile(broll.path)}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                transform: `scale(${interpolate(frame, [0, durationInFrames], [1.0, 1.08])})`,
              }}
            />
          )}
          <AbsoluteFill
            style={{
              background:
                "linear-gradient(180deg, rgba(7, 17, 31, 0.72) 0%, rgba(7, 17, 31, 0.32) 48%, rgba(7, 17, 31, 0.78) 100%)",
            }}
          />
        </>
      ) : (
        <AuroraCanvas variant="deep" intensity={0.75} />
      )}

      {/* Safe-Zone Content */}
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
          gap: 44,
          textAlign: "center",
        }}
      >
        <div
          style={{
            transform: `translateY(${interpolate(titleSpring, [0, 1], [36, 0])}px)`,
            opacity: interpolate(frame, [0, 8], [0, 1], {
              extrapolateRight: "clamp",
            }),
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 18,
          }}
        >
          <span
            style={{
              fontFamily: FONTS.ui,
              fontSize: 24,
              fontWeight: 700,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: COLORS.goldBright,
              padding: "9px 22px",
              borderRadius: 999,
              background: "rgba(216, 161, 68, 0.14)",
              border: "1px solid rgba(244, 201, 116, 0.35)",
            }}
          >
            Bible Study · Teaching · Worship
          </span>

          <h1
            style={{
              margin: 0,
              fontFamily: FONTS.ui,
              fontSize: 74,
              lineHeight: 1.05,
              fontWeight: 700,
              letterSpacing: "-0.025em",
              color: COLORS.inkLight,
              textShadow: "0 10px 32px rgba(0, 0, 0, 0.55)",
            }}
          >
            Still squinting at{" "}
            <span style={{ color: COLORS.goldBright }}>cluttered</span> Bible
            screens?
          </h1>
        </div>

        {/* When no external hook B-roll is supplied, show the visual contrast card */}
        {!broll && (
          <div
            style={{
              position: "relative",
              width: 740,
              height: 490,
              borderRadius: 34,
              overflow: "hidden",
              border: "1px solid rgba(255, 255, 255, 0.16)",
              background: "#161922",
              boxShadow: "0 28px 64px rgba(0, 0, 0, 0.55)",
              transform: `scale(${interpolate(titleSpring, [0, 1], [0.92, 1])})`,
            }}
          >
            {/* Cluttered "Before" mockup */}
            <div
              style={{
                position: "absolute",
                inset: 0,
                padding: 28,
                display: "flex",
                flexDirection: "column",
                gap: 16,
                opacity: 1 - wipeProgress * 0.9,
                filter: `blur(${wipeProgress * 6}px)`,
              }}
            >
              {/* Fake cluttered top ad banner */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  background: "rgba(255, 107, 107, 0.18)",
                  border: "1px solid rgba(255, 107, 107, 0.38)",
                  borderRadius: 12,
                  padding: "10px 16px",
                  fontFamily: FONTS.ui,
                  fontSize: 19,
                  color: "#ffb4b4",
                  transform: `translateX(${clutterDrift}px)`,
                }}
              >
                <span>SPONSORED BANNER · UPGRADE FOR $9.99/MO</span>
                <span>✕</span>
              </div>

              {/* Tiny cramped verses */}
              <div
                style={{
                  textAlign: "left",
                  fontFamily: FONTS.ui,
                  fontSize: 18,
                  lineHeight: 1.45,
                  color: "rgba(220, 226, 238, 0.45)",
                  background: "rgba(255, 255, 255, 0.04)",
                  borderRadius: 14,
                  padding: 18,
                }}
              >
                105 Your word is a lamp to my feet and a light to my path. 106 I
                have sworn and confirmed that I will keep Your righteous
                judgments. 107 I am severely afflicted; revive me, O LORD,
                according to Your word...
              </div>

              {/* Distracting notification toast */}
              <div
                style={{
                  marginTop: "auto",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  background: "rgba(255, 255, 255, 0.08)",
                  borderRadius: 14,
                  padding: "14px 18px",
                  fontFamily: FONTS.ui,
                  fontSize: 20,
                  color: "rgba(255, 255, 255, 0.65)",
                  transform: `translateX(${-clutterDrift}px)`,
                }}
              >
                <span>Pop-ups · Tiny text · Cluttered menus</span>
                <span style={{ color: "#ff858b", fontWeight: 700 }}>23+</span>
              </div>
            </div>

            {/* Clean Aurora reveal wiping in from the bottom */}
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: `linear-gradient(140deg, ${COLORS.auroraDeep} 0%, ${COLORS.auroraMid} 50%, ${COLORS.auroraViolet} 100%)`,
                clipPath: `inset(${(1 - wipeProgress) * 100}% 0 0 0)`,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                padding: 44,
                gap: 16,
              }}
            >
              <span
                style={{
                  fontFamily: FONTS.ui,
                  fontSize: 22,
                  fontWeight: 700,
                  letterSpacing: "0.14em",
                  color: COLORS.auroraMint,
                }}
              >
                PSALM 119:105 · BSB
              </span>
              <p
                style={{
                  margin: 0,
                  fontFamily: FONTS.scripture,
                  fontSize: 44,
                  lineHeight: 1.24,
                  fontWeight: 700,
                  color: COLORS.inkLight,
                }}
              >
                Your word is a lamp to my feet and a light to my path.
              </p>
            </div>
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};
