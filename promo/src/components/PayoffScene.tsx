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

interface PayoffSceneProps {
  broll: MediaSlot;
  bigScreenFallback: MediaSlot;
}

export const PayoffScene: React.FC<PayoffSceneProps> = ({
  broll,
  bigScreenFallback,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const enter = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 120, mass: 0.9 },
  });

  const gentleScale = interpolate(frame, [0, durationInFrames], [0.98, 1.03]);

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
                transform: `scale(${gentleScale})`,
              }}
            />
          )}
          <AbsoluteFill
            style={{
              background:
                "linear-gradient(180deg, rgba(7, 17, 31, 0.45) 0%, rgba(7, 17, 31, 0.25) 45%, rgba(7, 17, 31, 0.82) 100%)",
            }}
          />
        </>
      ) : (
        <AuroraCanvas variant="aurora" intensity={1.1} />
      )}

      {/* Safe-Zone Container */}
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
          justifyContent: broll ? "flex-end" : "center",
          gap: 42,
          paddingBottom: broll ? 32 : 0,
          boxSizing: "border-box",
          textAlign: "center",
        }}
      >
        {/* Widescreen Big Screen TV / Classroom Display visual when no B-roll is provided */}
        {!broll && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 18,
              transform: `scale(${interpolate(enter, [0, 1], [0.92, 1]) * gentleScale})`,
            }}
          >
            {/* Widescreen display frame */}
            <div
              style={{
                width: 810,
                height: 470,
                borderRadius: 28,
                padding: 12,
                background:
                  "linear-gradient(150deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.08) 100%)",
                boxShadow:
                  "0 36px 90px rgba(0, 0, 0, 0.72), 0 0 90px rgba(68, 215, 187, 0.22)",
                boxSizing: "border-box",
              }}
            >
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  borderRadius: 18,
                  overflow: "hidden",
                  position: "relative",
                  background: `linear-gradient(140deg, ${COLORS.auroraDeep} 0%, ${COLORS.auroraMid} 48%, ${COLORS.auroraViolet} 100%)`,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "36px 56px",
                  boxSizing: "border-box",
                }}
              >
                {/* Ambient light inside display */}
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    background:
                      "radial-gradient(circle at 18% 18%, rgba(68,215,187,0.3), transparent 38%), radial-gradient(circle at 82% 14%, rgba(171,110,255,0.32), transparent 42%)",
                  }}
                />
                {bigScreenFallback && bigScreenFallback.kind === "video" ? (
                  <OffthreadVideo
                    src={staticFile(bigScreenFallback.path)}
                    muted
                    style={{
                      position: "absolute",
                      inset: 0,
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      opacity: 0.92,
                    }}
                  />
                ) : (
                  <div
                    style={{
                      position: "relative",
                      zIndex: 1,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 18,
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
                      PSALM 23:1 · BSB
                    </span>
                    <p
                      style={{
                        margin: 0,
                        fontFamily: FONTS.scripture,
                        fontSize: 54,
                        lineHeight: 1.2,
                        fontWeight: 700,
                        color: COLORS.inkLight,
                        textShadow: "0 8px 26px rgba(0,0,0,0.42)",
                      }}
                    >
                      The LORD is my shepherd; I shall not want.
                    </p>
                  </div>
                )}

                {/* Subtle bottom-left brand watermark mirroring real Big Screen Mode */}
                <div
                  style={{
                    position: "absolute",
                    left: 24,
                    bottom: 18,
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    opacity: 0.85,
                  }}
                >
                  <Img
                    src={staticFile("brand/brand-mark.png")}
                    style={{ width: 34, height: "auto" }}
                  />
                  <span
                    style={{
                      fontFamily: FONTS.brand,
                      fontSize: 15,
                      letterSpacing: "0.08em",
                      color: COLORS.inkIvory,
                    }}
                  >
                    BIG SCREEN BIBLE
                  </span>
                </div>
              </div>
            </div>

            {/* Minimal display stand silhouette */}
            <div
              style={{
                width: 190,
                height: 8,
                borderRadius: 999,
                background: "rgba(255, 255, 255, 0.22)",
              }}
            />
          </div>
        )}

        {/* Value Reinforcement Block inside Safe Zone */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 20,
            transform: `translateY(${interpolate(enter, [0, 1], [32, 0])}px)`,
            opacity: interpolate(frame, [0, 10], [0, 1], {
              extrapolateRight: "clamp",
            }),
          }}
        >
          <h2
            style={{
              margin: 0,
              fontFamily: FONTS.scripture,
              fontSize: 64,
              lineHeight: 1.12,
              fontWeight: 700,
              color: COLORS.inkLight,
              textShadow: "0 10px 30px rgba(0, 0, 0, 0.55)",
            }}
          >
            Scripture, without
            <br />
            the distractions.
          </h2>

          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 14,
              padding: "14px 28px",
              borderRadius: 999,
              background: COLORS.glassFill,
              border: `1px solid ${COLORS.glassEdge}`,
              fontFamily: FONTS.ui,
              fontSize: 27,
              fontWeight: 600,
              color: COLORS.goldBright,
              boxShadow: "0 14px 36px rgba(0, 0, 0, 0.36)",
            }}
          >
            <span>Free</span>
            <span style={{ opacity: 0.45 }}>•</span>
            <span>Zero Ads</span>
            <span style={{ opacity: 0.45 }}>•</span>
            <span>Web, iOS & Android</span>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
