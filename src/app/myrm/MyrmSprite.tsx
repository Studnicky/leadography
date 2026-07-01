/**
 * MyrmSprite — the Myrm visual creature, fully animated.
 *
 * Renders the 17-state sprite system defined in design/myrm-spritesheet.html.
 * All CSS is embedded as an inline <style> element so the component is
 * self-contained (no external CSS import required). Myrm is a singleton in
 * MyrmPanel so style duplication per-render is not a concern.
 *
 * Eye gaze: a requestAnimationFrame loop lerps --gx/--gy CSS custom properties
 * on .myrm-eye toward the cursor position. Disabled when mood === 'degraded'
 * (Myrm is asleep).
 *
 * @module
 */

import type React from 'react';

import { useEffect, useRef } from 'react';

import type { MyrmMood } from '../../myrm/MyrmMood.js';

// ── CSS ───────────────────────────────────────────────────────────────────────
// Verbatim from design/myrm-spritesheet.html <style> block, excluding page-level
// layout styles (reset, body, header, grid, card). Stage dimensions are applied
// inline on the wrapper div.

const SPRITE_CSS = `
/* ═══════════════════════════════════════════════════════════════
   THEME VARIABLES — all Myrm colors are CSS custom properties.
   Switching a preset recolors the sprite simultaneously.
═══════════════════════════════════════════════════════════════ */
:root {
  --myrm-body-core: #2bd4c4;
  --myrm-body-edge: #0e6b66;
  --myrm-glow:      #2bd4c466;
  --myrm-iris-core: #ff8a3d;
  --myrm-iris-mid:  #ffb066;
  --myrm-iris-tip:  #ffd9a0;
  --myrm-pupil:     #04080f;
  --myrm-spark:     #ffffff;
  --myrm-scan:      #4a8abf;
  --tier-scale:     #2bd47a;
  --tier-poison:    #e2433f;
  --bg:             #04080f;
}

:root[data-theme="ember"] {
  --myrm-body-core: #ff8a3d;
  --myrm-body-edge: #7a2d12;
  --myrm-glow:      #ff8a3d55;
  --myrm-iris-core: #ffd24a;
  --myrm-iris-mid:  #ffe89a;
  --myrm-iris-tip:  #fff6d0;
  --myrm-pupil:     #0a0503;
  --myrm-spark:     #ffffff;
  --myrm-scan:      #ffb066;
  --tier-scale:     #6adc3c;
  --tier-poison:    #e2433f;
  --bg:             #120806;
}

:root[data-theme="verdant"] {
  --myrm-body-core: #2bd47a;
  --myrm-body-edge: #0e6b3e;
  --myrm-glow:      #2bd47a55;
  --myrm-iris-core: #ffcf4a;
  --myrm-iris-mid:  #ffe08a;
  --myrm-iris-tip:  #fff4cf;
  --myrm-pupil:     #040a06;
  --myrm-spark:     #ffffff;
  --myrm-scan:      #4ad48a;
  --tier-scale:     #2bd4c4;
  --tier-poison:    #e2433f;
  --bg:             #04100a;
}

:root[data-theme="daylight"] {
  --myrm-body-core: #1f9d96;
  --myrm-body-edge: #0c5f5a;
  --myrm-glow:      #1f9d9644;
  --myrm-iris-core: #ff8a3d;
  --myrm-iris-mid:  #ffb066;
  --myrm-iris-tip:  #ffd9a0;
  --myrm-pupil:     #0f1722;
  --myrm-spark:     #ffffff;
  --myrm-scan:      #2b7fb0;
  --tier-scale:     #1c8a4f;
  --tier-poison:    #c0332f;
  --bg:             #f5f7fa;
}

/* ═══════════════════════════════════════════════════════════════
   MYRM BASE CREATURE
═══════════════════════════════════════════════════════════════ */
.myrm {
  position: relative;
  width: 90px;
  height: 90px;
  flex-shrink: 0;
  z-index: 1;
  animation: float-bob 4.2s ease-in-out infinite, ghost-flicker 5.5s ease-in-out infinite;
  transition: filter 0.4s ease, opacity 0.35s ease;
}

.myrm::after {
  content: '';
  position: absolute;
  bottom: -26px;
  left: 50%;
  width: 30px;
  height: 34px;
  transform: translateX(-50%);
  background: radial-gradient(ellipse at top,
    color-mix(in srgb, var(--myrm-body-core) 45%, transparent) 0%,
    color-mix(in srgb, var(--myrm-body-edge) 30%, transparent) 45%,
    transparent 75%);
  clip-path: polygon(6% 0, 94% 0, 60% 100%, 40% 100%);
  border-radius: 50% 50% 50% 50% / 30% 30% 70% 70%;
  filter: blur(4px);
  opacity: 0.55;
  z-index: 0;
  animation: wisp-sway 3.2s ease-in-out infinite;
}

.myrm-body {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: radial-gradient(circle at 36% 30%,
    color-mix(in srgb, var(--myrm-spark) 45%, transparent) 0%,
    color-mix(in srgb, var(--myrm-body-core) 42%, transparent) 38%,
    color-mix(in srgb, var(--myrm-body-edge) 48%, transparent) 82%,
    color-mix(in srgb, var(--myrm-body-edge) 22%, transparent) 100%);
  border: 1px solid color-mix(in srgb, var(--myrm-body-core) 32%, transparent);
  box-shadow:
    0 0 22px var(--myrm-glow),
    0 0 44px var(--myrm-glow),
    inset 0 0 18px color-mix(in srgb, var(--myrm-spark) 22%, transparent);
  z-index: 1;
  transition: box-shadow 0.4s ease;
}

.myrm-body::before {
  content: '';
  position: absolute;
  inset: -7px;
  border-radius: 50%;
  background: radial-gradient(circle,
    color-mix(in srgb, var(--myrm-glow) 60%, transparent) 0%,
    transparent 70%);
  z-index: -1;
  animation: aura-breathe 4.2s ease-in-out infinite;
}

.myrm-blobs {
  position: absolute;
  inset: 10px;
  border-radius: 50%;
  overflow: hidden;
  filter: url('#goo');
  opacity: 0.5;
  z-index: 2;
}

.blob {
  position: absolute;
  border-radius: 42%;
  background: linear-gradient(180deg,
    var(--myrm-body-core) 0%,
    var(--myrm-iris-mid)  52%,
    var(--myrm-iris-core) 100%);
  animation: spin linear infinite;
}

@keyframes float-bob {
  0%, 100% { transform: translateY(-3px); }
  50%       { transform: translateY(4px); }
}
@keyframes ghost-flicker {
  0%, 100% { opacity: 0.95; }
  42%      { opacity: 0.72; }
  55%      { opacity: 0.88; }
  78%      { opacity: 0.66; }
}
@keyframes wisp-sway {
  0%, 100% { transform: translateX(-50%) scaleY(1)    skewX(0deg);  opacity: 0.55; }
  50%      { transform: translateX(-54%) scaleY(1.25) skewX(-6deg); opacity: 0.32; }
}
@keyframes aura-breathe {
  0%, 100% { transform: scale(1);    opacity: 0.8; }
  50%      { transform: scale(1.12); opacity: 1; }
}

.b1 { width: 55px; height: 55px; top: 17px; left: 8px;  animation-duration: 2.1s; transform-origin: 80% 80%; }
.b2 { width: 50px; height: 50px; top: 6px;  left: 30px; animation-duration: 1.8s; transform-origin: 20% 70%; animation-direction: reverse; }
.b3 { width: 60px; height: 60px; top: 22px; left: 18px; animation-duration: 2.4s; transform-origin: 60% 30%; }
.b4 { width: 45px; height: 45px; top: 36px; left: 4px;  animation-duration: 1.6s; transform-origin: 75% 25%; animation-direction: reverse; animation-delay: -0.8s; }
.b5 { width: 52px; height: 52px; top: 18px; left: 34px; animation-duration: 2.0s; transform-origin: 40% 60%; animation-delay: -1.2s; }

@keyframes spin { to { transform: rotate(360deg); } }

/* ── Eye ── */
.myrm-eye {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  z-index: 4;
  --gx: 0px;
  --gy: 0px;
}

.myrm-eye::before,
.myrm-eye::after {
  content: '';
  position: absolute;
  top: calc(50% - 30px);
  width: 4px;
  height: 17px;
  border-radius: 50% 50% 45% 45% / 70% 70% 30% 30%;
  background: linear-gradient(to top,
    color-mix(in srgb, var(--myrm-iris-core) 60%, transparent),
    color-mix(in srgb, var(--myrm-iris-tip) 35%, transparent) 70%,
    transparent);
  filter: blur(1.6px);
  opacity: 0.45;
  transform-origin: bottom center;
  z-index: 3;
}
.myrm-eye::before { left: calc(50% - 7px); animation: antenna-l 3.6s ease-in-out infinite; }
.myrm-eye::after  { left: calc(50% + 3px); animation: antenna-r 4.1s ease-in-out infinite; }
@keyframes antenna-l {
  0%, 100% { transform: translate(var(--gx, 0px), var(--gy, 0px)) rotate(-19deg); }
  50%      { transform: translate(var(--gx, 0px), var(--gy, 0px)) rotate(-11deg); }
}
@keyframes antenna-r {
  0%, 100% { transform: translate(var(--gx, 0px), var(--gy, 0px)) rotate( 19deg); }
  50%      { transform: translate(var(--gx, 0px), var(--gy, 0px)) rotate( 11deg); }
}

.myrm-head {
  position: absolute;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: var(--myrm-iris-mid);
  filter: blur(5px);
  box-shadow: 0 6px 12px var(--myrm-iris-core);
  animation: eye-drift 3s linear infinite;
  z-index: 1;
  transition: background 0.4s ease, box-shadow 0.4s ease;
}

.myrm-flames {
  position: absolute;
  width: 34px;
  height: 34px;
  z-index: 2;
}
.particle {
  position: absolute;
  bottom: 13px;
  left: 50%;
  border-radius: 50%;
  background: radial-gradient(var(--myrm-iris-tip) 20%, var(--myrm-iris-core) 90%);
  filter: blur(1.4px);
  opacity: 0;
  animation: flame-rise linear infinite;
}
.particle:nth-child(1) { width: 7px; height: 7px; --dx: -6px; animation-duration: 2.1s; animation-delay: 0s;    }
.particle:nth-child(2) { width: 5px; height: 5px; --dx:  4px; animation-duration: 1.7s; animation-delay: 0.5s;  }
.particle:nth-child(3) { width: 6px; height: 6px; --dx: -2px; animation-duration: 2.4s; animation-delay: 0.9s;  }
.particle:nth-child(4) { width: 4px; height: 4px; --dx:  7px; animation-duration: 1.5s; animation-delay: 1.35s; }
.particle:nth-child(5) { width: 6px; height: 6px; --dx: -8px; animation-duration: 2.2s; animation-delay: 0.65s; }
.particle:nth-child(6) { width: 5px; height: 5px; --dx:  3px; animation-duration: 1.9s; animation-delay: 1.6s;  }
.particle:nth-child(7) { width: 4px; height: 4px; --dx: -4px; animation-duration: 2.6s; animation-delay: 0.25s; }
.particle:nth-child(8) { width: 5px; height: 5px; --dx:  6px; animation-duration: 1.6s; animation-delay: 1.15s; }

@keyframes flame-rise {
  0%   { transform: translate(-50%, 4px)  scale(0.85); opacity: 0;    }
  12%  {                                               opacity: 0.9;  }
  34%  {                                               opacity: 0.45; }
  52%  {                                               opacity: 0.85; }
  74%  {                                               opacity: 0.35; }
  100% { transform: translate(calc(-50% + var(--dx, 0px)), -22px) scale(0.3); opacity: 0; }
}

.myrm-iris {
  position: absolute;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: radial-gradient(var(--myrm-spark) 20%, var(--myrm-iris-mid) 100%);
  box-shadow: 0 0 10px var(--myrm-iris-core);
  animation: eye-drift 5s alternate infinite;
  z-index: 3;
  transition: background 0.4s ease, box-shadow 0.4s ease;
}

.myrm-iris::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 12px;
  height: 20px;
  border-radius: 50%;
  background: radial-gradient(var(--myrm-pupil) 44%, var(--myrm-iris-core) 50%, transparent 60%);
  animation: blink 4s ease-in-out alternate infinite;
}

@keyframes eye-drift {
  0%   { transform: translate(var(--gx, 0px), var(--gy, 0px)); }
  50%  { transform: translate(calc(var(--gx, 0px) + 2px), calc(var(--gy, 0px) + 3px)); }
  100% { transform: translate(var(--gx, 0px), var(--gy, 0px)); }
}

@keyframes blink {
  20% { height: 15px; }
  30% { height: 0; transform: translate(-50%, -50%); }
  40% { height: 0; transform: translate(calc(-50% + 3px), calc(-50% + 5px)); }
  50% { height: 15px; transform: translate(calc(-50% + 3px), calc(-50% + 5px)); }
  70% { transform: translate(calc(-50% - 5px), calc(-50% - 5px)); }
  90% { transform: translate(-50%, -50%); }
}

@keyframes pulse {
  0%, 100% { opacity: 0.35; }
  50%       { opacity: 1; }
}

/* ═══════════════════════════════════════════════════════════════
   STATE OVERRIDES
═══════════════════════════════════════════════════════════════ */

.stage-dormant .b1 { animation-duration: 6.3s; }
.stage-dormant .b2 { animation-duration: 5.4s; }
.stage-dormant .b3 { animation-duration: 7.2s; }
.stage-dormant .b4 { animation-duration: 4.8s; }
.stage-dormant .b5 { animation-duration: 6.0s; }
.stage-dormant .particle  { animation-duration: 5s; opacity: 0.25; }
.stage-dormant .myrm-head { opacity: 0.4; animation-duration: 8s; }
.stage-dormant .myrm-iris { animation: eye-drift 9s ease-in-out alternate infinite; }
.stage-dormant .myrm-iris::before { animation: blink 6s ease-in-out infinite; opacity: 0.85; }
.stage-dormant .myrm-body { box-shadow: 0 0 8px var(--myrm-glow); }

.stage-degraded .myrm { filter: saturate(0.3) brightness(0.6); }
.stage-degraded .myrm-iris { animation: none; background: transparent; box-shadow: none; }
.stage-degraded .myrm-iris::before {
  animation: none;
  height: 3px;
  width: 16px;
  border-radius: 2px;
  background: var(--myrm-pupil);
  transform: translate(-50%, -50%);
  opacity: 0.85;
}
.stage-degraded .particle { opacity: 0.12; }
.zzz {
  position: absolute;
  top: 14px; right: 16px;
  width: 44px; height: 44px;
  pointer-events: none;
}
.zzz span {
  position: absolute;
  left: 0; bottom: 0;
  font-family: system-ui, sans-serif;
  font-weight: 800;
  color: var(--myrm-scan);
  opacity: 0;
  animation: zzz-float 3s ease-in-out infinite;
}
.zzz span:nth-child(1) { font-size: 10px; animation-delay: 0s; }
.zzz span:nth-child(2) { font-size: 14px; animation-delay: 1s; }
.zzz span:nth-child(3) { font-size: 19px; animation-delay: 2s; }
@keyframes zzz-float {
  0%   { opacity: 0;    transform: translate(0, 6px)      scale(0.7); }
  25%  { opacity: 0.95; }
  100% { opacity: 0;    transform: translate(16px, -26px) scale(1.1); }
}

.stage-confused .myrm { animation: wobble 0.45s ease-in-out infinite alternate; }
.stage-confused .myrm-head { animation: flicker 0.28s ease-in-out infinite alternate; }
.stage-confused .particle  { animation-duration: 0.55s; animation-timing-function: steps(2); }
.stage-confused .myrm-iris { animation: eye-drift 0.6s linear infinite; }

@keyframes wobble {
  from { transform: rotate(-5deg) scale(0.94); }
  to   { transform: rotate(5deg)  scale(1.06); }
}
@keyframes flicker {
  from { opacity: 0.25; box-shadow: 0 0 4px var(--myrm-iris-core); }
  to   { opacity: 0.9;  box-shadow: 0 8px 16px var(--myrm-iris-core); }
}

.stage-eureka .myrm-iris {
  background: radial-gradient(var(--myrm-spark) 20%, var(--tier-scale) 100%);
  box-shadow: 0 0 14px var(--tier-scale), 0 0 30px color-mix(in srgb, var(--tier-scale) 40%, transparent);
}
.stage-eureka .myrm-iris::before {
  background: radial-gradient(var(--myrm-pupil) 44%, var(--tier-scale) 50%, transparent 60%);
}
.stage-eureka .myrm-head { background: var(--tier-scale); box-shadow: 0 6px 14px var(--tier-scale); }
.stage-eureka .particle  { background: var(--tier-scale); border-color: var(--tier-scale); }
.stage-eureka .myrm-body { box-shadow: 0 0 28px color-mix(in srgb, var(--tier-scale) 50%, transparent); }

.stage-alert .myrm-iris {
  background: radial-gradient(var(--myrm-spark) 20%, var(--tier-poison) 100%);
  box-shadow: 0 0 14px var(--tier-poison), 0 0 30px color-mix(in srgb, var(--tier-poison) 40%, transparent);
  animation: alert-iris-pulse 0.8s ease-in-out infinite alternate, eye-drift 5s alternate infinite;
}
.stage-alert .myrm-iris::before {
  background: radial-gradient(var(--myrm-pupil) 44%, var(--tier-poison) 50%, transparent 60%);
}
.stage-alert .myrm-head { background: var(--tier-poison); box-shadow: 0 6px 14px var(--tier-poison); }
.stage-alert .particle  { background: var(--tier-poison); border-color: var(--tier-poison); }

@keyframes alert-iris-pulse {
  from { box-shadow: 0 0 8px var(--tier-poison); }
  to   { box-shadow: 0 0 22px var(--tier-poison), 0 0 40px color-mix(in srgb, var(--tier-poison) 50%, transparent); }
}

/* ═══════════════════════════════════════════════════════════════
   FX
═══════════════════════════════════════════════════════════════ */

/* Fade-in when FX elements are mounted on mood change */
@keyframes myrm-fx-enter {
  from { opacity: 0; }
  to   { opacity: 1; }
}

.fx {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  pointer-events: none;
  animation: myrm-fx-enter 0.35s ease;
}

/* Non-.fx FX containers also fade in on mount (containers have no own animation) */
.zzz, .fx-listen, .fx-stairs {
  animation: myrm-fx-enter 0.35s ease;
}

/* Listening */
.fx-listen {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 5px;
  pointer-events: none;
}
.fx-listen .shimmer-bar {
  background: var(--myrm-scan);
  transform-origin: right center;
  animation-direction: reverse;
}

/* Thinking / Deep orbits */
.fx-orbits {
  width: 132px;
  height: 132px;
  perspective: 380px;
  transform-style: preserve-3d;
  animation: orbit-precess 16s linear infinite;
}
@keyframes orbit-precess {
  from { transform: translate(-50%, -50%) rotate(0deg); }
  to   { transform: translate(-50%, -50%) rotate(360deg); }
}
.orbit {
  position: absolute;
  inset: 16px;
  transform-style: preserve-3d;
}
.orbit.o1 { transform: rotateZ(0deg)   rotateX(72deg); }
.orbit.o2 { transform: rotateZ(30deg)  rotateX(72deg); }
.orbit.o3 { transform: rotateZ(60deg)  rotateX(72deg); }
.orbit.o4 { transform: rotateZ(90deg)  rotateX(72deg); }
.orbit.o5 { transform: rotateZ(120deg) rotateX(72deg); }
.orbit.o6 { transform: rotateZ(150deg) rotateX(72deg); }
.orbit-path {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--myrm-scan) 18%, transparent);
}
.orbit-spin {
  position: absolute;
  inset: 0;
  transform-style: preserve-3d;
  animation: spin linear infinite;
}
.o1 .orbit-spin { animation-duration: 2.4s; }
.o2 .orbit-spin { animation-duration: 3.1s; animation-direction: reverse; }
.o3 .orbit-spin { animation-duration: 3.8s; }
.o4 .orbit-spin { animation-duration: 2.8s; animation-direction: reverse; }
.o5 .orbit-spin { animation-duration: 3.4s; }
.o6 .orbit-spin { animation-duration: 4.2s; animation-direction: reverse; }
.orb {
  position: absolute;
  top: -5px; left: 50%;
  width: 9px; height: 9px;
  margin-left: -4.5px;
  border-radius: 50%;
  box-shadow: 0 0 8px var(--myrm-glow);
}
.o1 .orb, .o4 .orb { background: var(--myrm-body-core); }
.o2 .orb, .o5 .orb { background: var(--myrm-iris-mid); }
.o3 .orb, .o6 .orb { background: var(--myrm-scan); }

/* Querying / Hits radar */
.fx-radar {
  width: 120px;
  height: 120px;
}
.radar-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 1px solid var(--myrm-scan);
  opacity: 0.3;
}
.radar-ring:nth-child(2) { inset: 12px; opacity: 0.2; }
.radar-sweep {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  animation: radar-rotate 2s linear infinite;
  overflow: hidden;
}
.radar-sweep::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: conic-gradient(
    from 0deg,
    var(--myrm-scan)                                          0deg,
    color-mix(in srgb, var(--myrm-scan) 40%, transparent)   18deg,
    transparent                                               50deg
  );
  opacity: 0.65;
}
@keyframes radar-rotate { to { transform: rotate(360deg); } }

.sonar-dot {
  position: absolute;
  width: 7px; height: 7px;
  border-radius: 50%;
  background: var(--myrm-scan);
  box-shadow: 0 0 7px var(--myrm-scan);
  animation: dot-blip 2s ease-in-out infinite;
}
.sonar-dot.n { top:  4px; left: 50%; margin-left: -3.5px; animation-delay: 0.1s; }
.sonar-dot.e { top: 50%; right:  4px; margin-top: -3.5px; animation-delay: 0.4s; }
.sonar-dot.s { bottom:  4px; left: 50%; margin-left: -3.5px; animation-delay: 0.7s; }
.sonar-dot.w { top: 50%; left:  4px; margin-top: -3.5px; animation-delay: 1.0s; }
@keyframes dot-blip {
  0%, 100% { transform: scale(0.7); opacity: 0.3; }
  50%       { transform: scale(1.5); opacity: 1; }
}

/* Processing stairs */
.fx-stairs {
  position: absolute;
  bottom: 10px;
  right: 10px;
  width: 52px;
  height: 46px;
  pointer-events: none;
  top: auto; left: auto;
  transform: none;
}
.stair {
  position: absolute;
  background: var(--myrm-body-core);
  opacity: 0.35;
  border-radius: 2px;
  height: 5px;
}
.stair:nth-child(1) { width: 18px; bottom: 0;    left: 0; }
.stair:nth-child(2) { width: 18px; bottom: 15px; left: 17px; }
.stair:nth-child(3) { width: 18px; bottom: 30px; left: 34px; }
.stair-ball {
  position: absolute;
  width: 9px; height: 9px;
  border-radius: 50%;
  background: var(--myrm-iris-core);
  box-shadow: 0 0 7px var(--myrm-iris-core);
  animation: stair-bounce 1.5s steps(3, end) infinite;
}
@keyframes stair-bounce {
  0%   { bottom: 6px;  left: 3px; }
  33%  { bottom: 21px; left: 20px; }
  66%  { bottom: 36px; left: 37px; }
  100% { bottom: 6px;  left: 3px; }
}

/* Indexing wave bands */
.fx-index {
  width: 98px;
  height: 98px;
}
.fx-index svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.wave-ellipse {
  fill: none;
  stroke: var(--myrm-scan);
  stroke-width: 1.4;
  stroke-dasharray: 6 4;
  animation: wave-flow 1.8s linear infinite;
}
.wave-ellipse:nth-child(2) { stroke-dasharray: 5 5; animation-delay: 0.6s; opacity: 0.7; }
.wave-ellipse:nth-child(3) { stroke-dasharray: 4 6; animation-delay: 1.2s; opacity: 0.45; }
@keyframes wave-flow {
  from { stroke-dashoffset: 0; }
  to   { stroke-dashoffset: 40; }
}

/* Speaking shimmer bars */
.shimmer-bar {
  height: 3px;
  border-radius: 2px;
  background: var(--myrm-body-core);
  box-shadow: 0 0 5px var(--myrm-glow);
  animation: shimmer-pulse 1.4s ease-in-out infinite;
  transform-origin: left center;
}
.shimmer-bar:nth-child(1) { width: 30px; animation-delay: 0s; }
.shimmer-bar:nth-child(2) { width: 24px; animation-delay: 0.14s; }
.shimmer-bar:nth-child(3) { width: 20px; animation-delay: 0.28s; }
.shimmer-bar:nth-child(4) { width: 28px; animation-delay: 0.42s; }
.shimmer-bar:nth-child(5) { width: 16px; animation-delay: 0.56s; }
.shimmer-bar:nth-child(6) { width: 22px; animation-delay: 0.7s; }
@keyframes shimmer-pulse {
  0%   { transform: scaleX(0.6); opacity: 0.25; }
  50%  { transform: scaleX(1.1); opacity: 1; }
  100% { transform: scaleX(0.6); opacity: 0.25; }
}

/* Generating scanline bloom */
.fx-generate {
  width: 90px;
  height: 90px;
  border-radius: 50%;
  overflow: hidden;
  animation: generate-chroma 3.2s linear infinite;
}
@keyframes generate-chroma {
  0%   { filter: saturate(1.6) hue-rotate(0deg); }
  100% { filter: saturate(1.6) hue-rotate(360deg); }
}
.fx-generate::before {
  content: '';
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(
    0deg,
    transparent,
    transparent 2px,
    color-mix(in srgb, var(--myrm-scan) 18%, transparent) 2px,
    color-mix(in srgb, var(--myrm-scan) 18%, transparent) 3px
  );
  animation: scan-move 1.2s linear infinite;
  border-radius: 50%;
  pointer-events: none;
}
.fx-generate::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    transparent 0%,
    color-mix(in srgb, var(--myrm-scan) 50%, transparent) 48%,
    color-mix(in srgb, var(--myrm-scan) 50%, transparent) 52%,
    transparent 100%
  );
  animation: bloom-sweep 2.4s ease-in-out infinite;
  border-radius: 50%;
  pointer-events: none;
}
@keyframes scan-move {
  from { background-position: 0 0; }
  to   { background-position: 0 36px; }
}
@keyframes bloom-sweep {
  0%   { transform: translateY(-100%); opacity: 0; }
  20%  { opacity: 0.8; }
  80%  { opacity: 0.8; }
  100% { transform: translateY(100%); opacity: 0; }
}

/* Micro busy */
.fx-micro {
  position: absolute;
  bottom: 12px;
  right: 12px;
  width: 26px;
  height: 26px;
  pointer-events: none;
  top: auto; left: auto;
  transform: none;
  animation: micro-rotate 3.6s linear infinite;
}
.micro-dot {
  position: absolute;
  width: 6px; height: 6px;
  border-radius: 50%;
  background: var(--myrm-body-core);
  animation: micro-morph 1.8s ease-in-out infinite;
}
.micro-dot:nth-child(1) { top: 0;    left: 50%; margin-left: -3px; animation-delay: 0s; }
.micro-dot:nth-child(2) { top: 50%;  right: 0;  margin-top: -3px;  animation-delay: 0.45s; }
.micro-dot:nth-child(3) { bottom: 0; left: 50%; margin-left: -3px; animation-delay: 0.9s; }
.micro-dot:nth-child(4) { top: 50%;  left: 0;   margin-top: -3px;  animation-delay: 1.35s; }
@keyframes micro-rotate { to { transform: rotate(360deg); } }
@keyframes micro-morph {
  0%, 100% { transform: scale(0.6); opacity: 0.35; border-radius: 50%; }
  50%       { transform: scale(1.4); opacity: 1;    border-radius: 25%; }
}

/* Eureka burst rings */
.fx-eureka {
  width: 90px;
  height: 90px;
}
.eureka-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 2.5px solid var(--tier-scale);
  opacity: 0;
  animation: eureka-burst 2s ease-out infinite;
}
.eureka-ring:nth-child(1) { animation-delay: 0s; }
.eureka-ring:nth-child(2) { animation-delay: 1s; }
@keyframes eureka-burst {
  0%   { transform: scale(0.4); opacity: 0;   border-width: 3px; }
  15%  { opacity: 0.7; }
  100% { transform: scale(2.8); opacity: 0;   border-width: 1px; }
}

/* Alert z-pulse rings */
.fx-alert {
  width: 90px;
  height: 90px;
  perspective: 300px;
}
.alert-ring {
  position: absolute;
  inset: 8px;
  border: 2px solid var(--tier-poison);
  clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%);
  opacity: 0;
  animation: alert-zpulse 1.6s ease-out infinite;
}
.alert-ring:nth-child(1) { animation-delay: 0s; }
.alert-ring:nth-child(2) { animation-delay: 0.4s; }
.alert-ring:nth-child(3) { animation-delay: 0.8s; }
.alert-ring:nth-child(4) { animation-delay: 1.2s; }
@keyframes alert-zpulse {
  0%   { transform: scale(0.35) translateZ(0); opacity: 1; }
  50%  { opacity: 0.6; }
  100% { transform: scale(2.1) translateZ(0);  opacity: 0; }
}

/* Ping rush rings */
.fx-ping {
  width: 90px;
  height: 90px;
  perspective: 320px;
}
.ping-ring {
  position: absolute;
  inset: 18px;
  border: 3px solid var(--myrm-scan);
  clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%);
  animation: ping-rush 1.8s ease-out infinite;
  box-shadow: 0 0 8px var(--myrm-scan);
}
.ping-ring:nth-child(2) { animation-delay: 0.9s; opacity: 0.5; inset: 22px; }
@keyframes ping-rush {
  0%   { transform: translateZ(-120px) scale(0.3); opacity: 1; }
  100% { transform: translateZ(80px)  scale(1.6); opacity: 0; }
}
`;

// ── FX renderer ───────────────────────────────────────────────────────────────

function renderFx(mood: MyrmMood.Type): React.JSX.Element | null {
  switch (mood) {
    case 'alert':
      return (
        <div className="fx fx-alert">
          <div className="alert-ring"/>
          <div className="alert-ring"/>
          <div className="alert-ring"/>
          <div className="alert-ring"/>
        </div>
      );
    case 'confused':
    case 'dormant':

    case 'idle':
      return null;

    case 'deep':
      return (
        <div className="fx fx-orbits">
          <div className="orbit o1"><div className="orbit-path"/><div className="orbit-spin"><div className="orb"/></div></div>
          <div className="orbit o2"><div className="orbit-path"/><div className="orbit-spin"><div className="orb"/></div></div>
          <div className="orbit o3"><div className="orbit-path"/><div className="orbit-spin"><div className="orb"/></div></div>
          <div className="orbit o4"><div className="orbit-path"/><div className="orbit-spin"><div className="orb"/></div></div>
          <div className="orbit o5"><div className="orbit-path"/><div className="orbit-spin"><div className="orb"/></div></div>
          <div className="orbit o6"><div className="orbit-path"/><div className="orbit-spin"><div className="orb"/></div></div>
        </div>
      );

    case 'degraded':
      return (
        <div className="zzz">
          <span>{'z'}</span>
          <span>{'z'}</span>
          <span>{'z'}</span>
        </div>
      );

    case 'eureka':
      return (
        <div className="fx fx-eureka">
          <div className="eureka-ring"/>
          <div className="eureka-ring"/>
        </div>
      );

    case 'generating':
      return <div className="fx fx-generate"/>;

    case 'hits':
      return (
        <div className="fx fx-radar">
          <div className="radar-ring"/>
          <div className="radar-ring"/>
          <div className="radar-sweep"/>
          <div className="sonar-dot n"/>
          <div className="sonar-dot e"/>
          <div className="sonar-dot s"/>
          <div className="sonar-dot w"/>
        </div>
      );

    case 'indexing':
      return (
        <div className="fx fx-index">
          <svg viewBox="0 0 98 98" xmlns="http://www.w3.org/2000/svg" aria-hidden={true}>
            <ellipse cx="49" cy="36" rx="42" ry="10" className="wave-ellipse"/>
            <ellipse cx="49" cy="49" rx="44" ry="13" className="wave-ellipse"/>
            <ellipse cx="49" cy="62" rx="42" ry="10" className="wave-ellipse"/>
          </svg>
        </div>
      );

    case 'listening':
      return (
        <div className="fx-listen">
          <div className="shimmer-bar"/>
          <div className="shimmer-bar"/>
          <div className="shimmer-bar"/>
          <div className="shimmer-bar"/>
          <div className="shimmer-bar"/>
          <div className="shimmer-bar"/>
        </div>
      );

    case 'micro':
      return (
        <div className="fx-micro">
          <span className="micro-dot"/>
          <span className="micro-dot"/>
          <span className="micro-dot"/>
          <span className="micro-dot"/>
        </div>
      );

    case 'ping':
      return (
        <div className="fx fx-ping">
          <div className="ping-ring"/>
          <div className="ping-ring"/>
        </div>
      );

    case 'processing':
      return (
        <div className="fx-stairs">
          <div className="stair"/>
          <div className="stair"/>
          <div className="stair"/>
          <div className="stair-ball"/>
        </div>
      );

    case 'querying':
      return (
        <div className="fx fx-radar">
          <div className="radar-ring"/>
          <div className="radar-ring"/>
          <div className="radar-sweep"/>
        </div>
      );

    case 'speaking':
      return (
        <div style={{
          'display': 'flex',
          'flexDirection': 'column',
          'gap': 5,
          'pointerEvents': 'none',
          'position': 'absolute',
          'right': 10,
          'top': '50%',
          'transform': 'translateY(-50%)'
        }}>
          <div className="shimmer-bar"/>
          <div className="shimmer-bar"/>
          <div className="shimmer-bar"/>
          <div className="shimmer-bar"/>
          <div className="shimmer-bar"/>
          <div className="shimmer-bar"/>
        </div>
      );

    case 'thinking':
      return (
        <div className="fx fx-orbits">
          <div className="orbit o1"><div className="orbit-path"/><div className="orbit-spin"><div className="orb"/></div></div>
          <div className="orbit o3"><div className="orbit-path"/><div className="orbit-spin"><div className="orb"/></div></div>
          <div className="orbit o5"><div className="orbit-path"/><div className="orbit-spin"><div className="orb"/></div></div>
        </div>
      );
    default:
      return null;
  }
}

// ── Component ─────────────────────────────────────────────────────────────────

type PropsType = {
  'mood': MyrmMood.Type;
  'size'?: number;
};

export function MyrmSprite({ mood, size = 90 }: PropsType): React.JSX.Element {
  const eyeRef = useRef<HTMLDivElement>(null);

  // Eye gaze: lerp --gx/--gy toward the pointer via RAF. Disabled when asleep.
  useEffect((): (() => void) => {
    if (mood === 'degraded') { return (): void => { /* gaze disabled: degraded mood */ }; }

    let gx = 0;
    let gy = 0;
    let ptrX: number | null = null;
    let ptrY: number | null = null;
    let rafId = 0;
    const MAX = 7.5;
    const EASE = 0.12;

    const handleMouseMove = (e: MouseEvent): void => {
      ptrX = e.clientX;
      ptrY = e.clientY;
    };
    const handleMouseLeave = (): void => {
      ptrX = null;
      ptrY = null;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseleave', handleMouseLeave);

    const tick = (): void => {
      const eye = eyeRef.current;
      if (eye !== null) {
        let tx = 0;
        let ty = 0;
        if (ptrX !== null && ptrY !== null) {
          const r = eye.getBoundingClientRect();
          const dx = ptrX - (r.left + r.width / 2);
          const dy = ptrY - (r.top + r.height / 2);
          const rawD = Math.hypot(dx, dy);
          const d = rawD !== 0 ? rawD : 1;
          const reach = Math.min(1, d / 40);
          tx = (dx / d) * MAX * reach;
          ty = (dy / d) * MAX * reach;
        }
        gx += (tx - gx) * EASE;
        gy += (ty - gy) * EASE;
        eye.style.setProperty('--gx', `${gx.toFixed(2)}px`);
        eye.style.setProperty('--gy', `${gy.toFixed(2)}px`);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return (): void => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, [mood]);

  // Body offset: listening shifts Myrm right (bars on left), speaking shifts left.
  const myrmStyle: React.CSSProperties = {
    ...(mood === 'listening' ? { 'left': 14, 'position': 'relative' as const } : {}),
    ...(mood === 'speaking'  ? { 'left': -14, 'position': 'relative' as const } : {}),
    ...(size !== 90 ? { 'height': size, 'width': size } : {})
  };

  return (
    <>
      {/* Inline styles: self-contained, no external CSS file required */}
      <style>{SPRITE_CSS}</style>

      {/* Goo / metaball filter for the lava-blob body */}
      <svg
        style={{ 'height': 0, 'overflow': 'hidden', 'position': 'absolute', 'width': 0 }}
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden={true}
      >
        <defs>
          <filter id="goo" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="blur"/>
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9"
              result="goo"
            />
          </filter>
        </defs>
      </svg>

      {/* Stage: 160×160 clip area — carries the mood class and data-mood for CSS state overrides */}
      <div
        className={`stage-${mood}`}
        data-mood={mood}
        style={{
          'alignItems': 'center',
          'borderRadius': 6,
          'display': 'flex',
          'height': 160,
          'justifyContent': 'center',
          'overflow': 'hidden',
          'position': 'relative',
          'transition': 'opacity 0.35s ease',
          'width': 160
        }}
      >
        {/* Myrm creature */}
        <div className="myrm" style={myrmStyle}>
          <div className="myrm-body">
            <div className="myrm-blobs">
              <div className="blob b1"/>
              <div className="blob b2"/>
              <div className="blob b3"/>
              <div className="blob b4"/>
              <div className="blob b5"/>
            </div>
          </div>
          <div className="myrm-eye" ref={eyeRef}>
            <div className="myrm-head"/>
            <div className="myrm-flames">
              <div className="particle"/>
              <div className="particle"/>
              <div className="particle"/>
              <div className="particle"/>
              <div className="particle"/>
              <div className="particle"/>
              <div className="particle"/>
              <div className="particle"/>
            </div>
            <div className="myrm-iris"/>
          </div>
        </div>

        {/* Mood FX */}
        {renderFx(mood)}
      </div>
    </>
  );
}
