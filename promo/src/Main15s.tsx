import React from "react";
import {
  AbsoluteFill,
  Audio,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { loadBrandFonts } from "./fonts";
import { mediaManifest } from "./generated-media-manifest";
import { BEATS } from "./tokens";
import { BrandEndCard } from "./components/BrandEndCard";
import { CaptureShowcase } from "./components/CaptureShowcase";
import { HookScene } from "./components/HookScene";
import { PayoffScene } from "./components/PayoffScene";
import { SafeZoneOverlay } from "./components/SafeZoneOverlay";

export interface Main15sProps {
  showSafeZones?: boolean;
}

export const Main15s: React.FC<Main15sProps> = ({ showSafeZones = false }) => {
  loadBrandFonts();

  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const hasVoiceover = Boolean(mediaManifest.audio.voiceover);
  const musicPeak = hasVoiceover ? 0.2 : 0.42;

  const musicVolume = (f: number) => {
    const fadeIn = interpolate(f, [0, 20], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const swell = interpolate(f, [375, 415], [1, hasVoiceover ? 1.45 : 1.05], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const fadeOut = interpolate(
      f,
      [durationInFrames - 24, durationInFrames],
      [1, 0],
      {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      },
    );
    return musicPeak * fadeIn * swell * fadeOut;
  };

  return (
    <AbsoluteFill style={{ backgroundColor: "#071724" }}>
      {/* Music bed: original Big Screen Bible soundscape (First Light) */}
      {mediaManifest.audio.musicBed ? (
        <Audio
          src={staticFile(mediaManifest.audio.musicBed)}
          volume={musicVolume}
        />
      ) : null}

      {/* Optional recorded voiceover track (promo/assets/audio/vo-master.wav) */}
      {mediaManifest.audio.voiceover ? (
        <Audio src={staticFile(mediaManifest.audio.voiceover)} volume={1} />
      ) : null}

      {/* Beat 1 (0.0s – 2.8s): Hook */}
      <Sequence from={BEATS.hook.from} durationInFrames={BEATS.hook.duration}>
        <HookScene broll={mediaManifest.broll.hook} />
      </Sequence>

      {/* Beat 2 (2.67s – 5.87s): Product Proof A — Live Big Screen Mode */}
      <Sequence
        from={BEATS.bigScreen.from}
        durationInFrames={BEATS.bigScreen.duration}
      >
        <CaptureShowcase
          media={mediaManifest.captures.bigScreen}
          eyebrow="Big Screen Mode"
          headline="One tap to clear Scripture."
          sublabel="Flowing Light · Verse-by-verse display"
          bgVariant="aurora"
          motion="zoomIn"
          videoStartFrom={18}
        />
      </Sequence>

      {/* Beat 3 (5.87s – 8.00s): Product Proof B — Live Parallel Study */}
      <Sequence
        from={BEATS.parallel.from}
        durationInFrames={BEATS.parallel.duration}
      >
        <CaptureShowcase
          media={mediaManifest.captures.parallel}
          eyebrow="Parallel Study"
          headline="Compare 31 translations."
          sublabel="7 languages · Bilingual Big Screen"
          bgVariant="deep"
          motion="panUp"
          videoStartFrom={6}
        />
      </Sequence>

      {/* Beat 4A (8.00s – 9.60s): Product Proof C — Live Reader & Cross-References */}
      <Sequence
        from={BEATS.reader.from}
        durationInFrames={BEATS.reader.duration}
      >
        <CaptureShowcase
          media={mediaManifest.captures.reader}
          eyebrow="Study Deeper"
          headline="Instant cross-references."
          sublabel="Original Languages · Study Insights"
          bgVariant="aurora"
          motion="subtleTilt"
          videoStartFrom={14}
        />
      </Sequence>

      {/* Beat 4B (9.60s – 11.00s): Product Proof D — Live Presentation Themes */}
      <Sequence
        from={BEATS.themes.from}
        durationInFrames={BEATS.themes.duration}
      >
        <CaptureShowcase
          media={mediaManifest.captures.themes}
          eyebrow="17 Big Screen Themes"
          headline="Make it match your room."
          sublabel="Aurora · Sunset · Paper · 6 offline Bibles"
          bgVariant="sunset"
          motion="subtleTilt"
          videoStartFrom={14}
        />
      </Sequence>

      {/* Beat 5 (11.00s – 13.00s): Payoff — Shared Viewing Moment */}
      <Sequence
        from={BEATS.payoff.from}
        durationInFrames={BEATS.payoff.duration}
      >
        <PayoffScene
          broll={mediaManifest.broll.payoff}
          bigScreenFallback={null}
        />
      </Sequence>

      {/* Beat 6 (13.0s – 15.0s): Brand Lockup & CTA */}
      <Sequence from={BEATS.cta.from} durationInFrames={BEATS.cta.duration}>
        <BrandEndCard />
      </Sequence>

      {/* Subtle gold progress hairline strictly above the bottom safe-zone boundary */}
      <div
        style={{
          position: "absolute",
          left: 70,
          bottom: 448,
          width: 850,
          height: 3,
          borderRadius: 999,
          background: "rgba(255, 255, 255, 0.14)",
          overflow: "hidden",
          opacity: frame < BEATS.cta.from ? 0.85 : 0,
        }}
      >
        <div
          style={{
            width: `${(frame / durationInFrames) * 100}%`,
            height: "100%",
            background: "linear-gradient(90deg, #78d9d1 0%, #f4c974 100%)",
          }}
        />
      </div>

      {showSafeZones ? <SafeZoneOverlay /> : null}
    </AbsoluteFill>
  );
};
