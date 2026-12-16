import * as THREE from 'three';
import type { BuiltCarRig } from './carMesh';
import type { TrackProjection, TrackSpline } from './trackMath';
import type { CarSpec, CheatState, ComputedCarPerf, InputState } from './types';

export const SPEED_TO_KMH = 3.7;
export const DRIFT_GRACE_SECONDS = 1.75;

export interface CarEntity {
  id: string;
  name: string;
  isPlayer: boolean;
  spec: CarSpec;
  perf?: ComputedCarPerf;
  color: string;
  rig: BuiltCarRig;

  // Spatial physics (car faces -Z at heading = 0; forward = (-sin h, -cos h), right = (cos h, -sin h))
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  steerSmooth: number;
  steerVisual: number;
  yawRate: number;
  driftFactor: number;
  slipAngle: number; // rad
  speed: number;
  vForward: number;
  vRight: number;
  wheelSpin: number;
  roll: number;
  pitch: number;
  backfire: number;
  prevThrottle: boolean;
  braking: boolean;

  // Drivetrain & nitro
  gear: number;
  rpmRatio: number;
  nitro: number; // 0..100
  isBoosting: boolean;

  // Track progression
  segIdx: number;
  s: number;
  prevS: number;
  lateral: number;
  onShoulder: boolean;
  lap: number; // 1-based while racing
  checkpoint: number; // 0..3 required in order before lap finishes
  totalProgress: number;
  finished: boolean;
  finishTime: number;
  wrongWayTimer: number;

  // Drift scoring
  totalDriftScore: number;
  pendingDriftScore: number;
  driftMultiplier: number;
  driftGrace: number;
  driftSign: -1 | 0 | 1;
  driftDuration: number;
  bestCombo: number;
  clipsHit: number;
  hitClipsThisLap: Set<number>;
  isDrifting: boolean;
  smokeAccum: number;

  // AI tuning
  aiLaneOffset: number;
  aiSkill: number;
  aiLookahead: number;
  aiDriftBias: number;
}

export interface StepEvents {
  wallImpact: {
    strength: number;
    hard: boolean;
    x: number;
    z: number;
    nx: number;
    nz: number;
  } | null;
  clipZoneHit: number | null;
  transitioned: boolean;
  bankedScore: number;
  bankedMultiplier: number;
  comboLost: boolean;
  lapCompleted: boolean;
  raceFinished: boolean;
}

export function createCarEntity(params: {
  id: string;
  name: string;
  isPlayer: boolean;
  spec: CarSpec;
  perf?: ComputedCarPerf;
  color: string;
  rig: BuiltCarRig;
  aiIndex?: number;
}): CarEntity {
  const aiIdx = params.aiIndex ?? 0;
  return {
    id: params.id,
    name: params.name,
    isPlayer: params.isPlayer,
    spec: params.spec,
    perf: params.perf,
    color: params.color,
    rig: params.rig,
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    heading: 0,
    steerSmooth: 0,
    steerVisual: 0,
    yawRate: 0,
    driftFactor: 0,
    slipAngle: 0,
    speed: 0,
    vForward: 0,
    vRight: 0,
    wheelSpin: 0,
    roll: 0,
    pitch: 0,
    backfire: 0,
    prevThrottle: false,
    braking: false,
    gear: 1,
    rpmRatio: 0.16,
    nitro: 45,
    isBoosting: false,
    segIdx: 0,
    s: 0,
    prevS: 0,
    lateral: 0,
    onShoulder: false,
    lap: 1,
    checkpoint: 0,
    totalProgress: 0,
    finished: false,
    finishTime: 0,
    wrongWayTimer: 0,
    totalDriftScore: 0,
    pendingDriftScore: 0,
    driftMultiplier: 1,
    driftGrace: 0,
    driftSign: 0,
    driftDuration: 0,
    bestCombo: 0,
    clipsHit: 0,
    hitClipsThisLap: new Set(),
    isDrifting: false,
    smokeAccum: 0,
    aiLaneOffset: [-2.8, 2.4, -0.4][aiIdx % 3],
    aiSkill: [0.91, 0.85, 0.79][aiIdx % 3],
    aiLookahead: [19, 17, 21][aiIdx % 3],
    aiDriftBias: [0.8, 1.0, 0.65][aiIdx % 3],
  };
}

export function placeCarOnTrack(car: CarEntity, spline: TrackSpline, s: number, lateral: number): void {
  const sample = spline.sampleAtS(s);
  car.x = sample.x + sample.rx * lateral;
  car.z = sample.z + sample.rz * lateral;
  car.heading = spline.headingFromTangent(sample.tx, sample.tz);
  car.vx = 0;
  car.vz = 0;
  car.speed = 0;
  car.vForward = 0;
  car.vRight = 0;
  car.steerSmooth = 0;
  car.steerVisual = 0;
  car.yawRate = 0;
  car.driftFactor = 0;
  car.slipAngle = 0;
  car.roll = 0;
  car.pitch = 0;
  car.backfire = 0;
  car.isBoosting = false;
  car.braking = false;
  car.wrongWayTimer = 0;

  const proj = spline.project(car.x, car.z, -1);
  car.segIdx = proj.segIdx;
  car.s = proj.s;
  car.prevS = proj.s;
  car.lateral = proj.lateral;
  car.onShoulder = Math.abs(proj.lateral) > spline.config.roadHalfWidth;
  car.rig.root.position.set(car.x, 0, car.z);
  car.rig.root.rotation.y = car.heading;
}

export function resetCarRaceState(car: CarEntity, spline: TrackSpline, s: number, lateral: number): void {
  placeCarOnTrack(car, spline, s, lateral);
  car.gear = 1;
  car.rpmRatio = 0.18;
  car.nitro = 50;
  car.lap = 1;
  car.checkpoint = 0;
  car.finished = false;
  car.finishTime = 0;
  car.totalDriftScore = 0;
  car.pendingDriftScore = 0;
  car.driftMultiplier = 1;
  car.driftGrace = 0;
  car.driftSign = 0;
  car.driftDuration = 0;
  car.bestCombo = 0;
  car.clipsHit = 0;
  car.hitClipsThisLap.clear();
  car.isDrifting = false;
  // Slightly negative starting progress if placed just behind start/finish line
  const signedStart = s > spline.totalLength * 0.5 ? s - spline.totalLength : s;
  car.totalProgress = signedStart;
}

export function stepCarPhysics(
  car: CarEntity,
  input: InputState,
  spline: TrackSpline,
  dt: number,
  raceTime: number,
  totalLaps: number,
  speedScale = 1,
  cheats?: CheatState | null,
): StepEvents {
  const events: StepEvents = {
    wallImpact: null,
    clipZoneHit: null,
    transitioned: false,
    bankedScore: 0,
    bankedMultiplier: 1,
    comboLost: false,
    lapCompleted: false,
    raceFinished: false,
  };

  const p = car.perf?.physics ?? car.spec.physics;
  const activeCheats = car.isPlayer && cheats ? cheats : null;
  const cheatSpeed = activeCheats ? Math.max(1, activeCheats.speedMultiplier) : 1;
  const driftCheatMult = activeCheats ? Math.max(1, activeCheats.driftScoreMult) : 1;
  const nitroPowerMult = car.perf?.nitroPowerMult ?? 1;
  const nitroDrainMult = car.perf?.nitroDrainMult ?? 1;
  const slipBonus = (car.perf?.maxSafeSlipBonus ?? 0) + (activeCheats?.autoDrift ? 0.28 : 0);
  const isAnalog = input.steerAxis !== null && input.steerAxis !== undefined;
  let rawSteer = 0;
  if (isAnalog) {
    const clamped = THREE.MathUtils.clamp(input.steerAxis as number, -1, 1);
    const dead = 0.05;
    if (Math.abs(clamped) > dead) {
      const norm = (Math.abs(clamped) - dead) / (1 - dead);
      // Progressive curve: silky micro-adjustments near center, crisp lock at edges
      rawSteer = Math.sign(clamped) * (0.48 * norm + 0.52 * norm * norm);
    }
  } else {
    rawSteer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  }
  const steerLambda = isAnalog ? 20.0 : rawSteer === 0 ? 16.5 : 11.8;
  car.steerSmooth = THREE.MathUtils.damp(car.steerSmooth, rawSteer, steerLambda, dt);

  const fx = -Math.sin(car.heading);
  const fz = -Math.cos(car.heading);
  const rx = Math.cos(car.heading);
  const rz = -Math.sin(car.heading);

  let vForward = car.vx * fx + car.vz * fz;
  let vRight = car.vx * rx + car.vz * rz;
  const speed = Math.hypot(vForward, vRight);
  const slipAngle = speed > 2.2 ? Math.atan2(vRight, Math.abs(vForward) + 0.8) : 0;
  const absSlip = Math.abs(slipAngle);

  // Nitro boost handling
  if (activeCheats?.infiniteNitro) {
    car.nitro = 100;
  }
  const wantsBoost = input.nitro && car.nitro > 1.5 && (input.throttle || vForward > 8) && !input.brake;
  car.isBoosting = wantsBoost;
  if (wantsBoost) {
    if (!activeCheats?.infiniteNitro) {
      car.nitro = Math.max(0, car.nitro - 30 * nitroDrainMult * dt);
    }
  } else {
    // Slow trickle regen so players are never completely stranded
    car.nitro = Math.min(100, car.nitro + 1.4 * dt);
  }

  // Drift engagement factor (0 = planted grip, 1 = full controllable drift)
  const handbrakeSlide = input.handbrake && speed > 10;
  const autoDrift = Boolean(activeCheats?.autoDrift);
  const powerSlide =
    Math.abs(car.steerSmooth) > (autoDrift ? 0.44 : 0.62) &&
    speed > (autoDrift ? 14 : 20) &&
    (input.throttle || wantsBoost);
  const targetDrift = handbrakeSlide ? 1.0 : absSlip > (autoDrift ? 0.16 : 0.22) || powerSlide ? 1.0 : 0.0;
  // Recover grip briskly when straightening out so corner exits never feel icy/floaty
  const driftLambda = targetDrift > car.driftFactor ? (autoDrift ? 9.8 : 7.8) : 6.4;
  car.driftFactor = THREE.MathUtils.damp(car.driftFactor, targetDrift, driftLambda, dt);

  // Steering & yaw dynamics with smooth anti-spin protection
  const speedFactor = THREE.MathUtils.clamp(speed / 8.5, 0, 1);
  const reverseSign = vForward < -1.0 ? -1 : 1;
  const highSpeedScale = THREE.MathUtils.lerp(1.08, 0.8, THREE.MathUtils.clamp(speed / (p.maxSpeed * cheatSpeed), 0, 1));
  const handbrakeYawBoost = handbrakeSlide ? 1.38 : autoDrift ? 1.14 : 1.0;

  let targetYaw = car.steerSmooth * p.turnRate * speedFactor * reverseSign * highSpeedScale * handbrakeYawBoost;

  // Drift angle assist: nudge nose nicely into wide slide, prevent spinout, and settle cleanly on thumb release
  const maxSafeSlip = (handbrakeSlide ? 0.9 : 0.78) + slipBonus;
  if (vForward > 3 && (car.driftFactor > 0.1 || absSlip > 0.14)) {
    const slipSign = Math.sign(slipAngle);
    const steeringDeeper = slipSign !== 0 && Math.sign(car.steerSmooth) === slipSign;
    if (absSlip > 0.5 && steeringDeeper) {
      const excess = THREE.MathUtils.clamp((absSlip - 0.5) / Math.max(0.2, maxSafeSlip - 0.5), 0, 1);
      targetYaw *= 1 - excess * 0.92;
    }
    if (absSlip > maxSafeSlip) {
      const restore = (absSlip - maxSafeSlip) * 9.0;
      targetYaw -= slipSign * restore;
    } else if (!handbrakeSlide && Math.abs(car.steerSmooth) < 0.14 && absSlip > 0.08) {
      // Gentle self-aligning torque so lifting your finger exits a drift cleanly without fishtailing
      targetYaw -= slipSign * absSlip * 1.45;
    }
  }

  car.yawRate = THREE.MathUtils.damp(car.yawRate, targetYaw, handbrakeSlide ? 14.5 : 11.8, dt);
  car.heading += car.yawRate * dt;

  // Recompute basis after yaw update
  const nfx = -Math.sin(car.heading);
  const nfz = -Math.cos(car.heading);
  const nrx = Math.cos(car.heading);
  const nrz = -Math.sin(car.heading);

  vForward = car.vx * nfx + car.vz * nfz;
  vRight = car.vx * nrx + car.vz * nrz;

  // Longitudinal forces (throttle, brake, reverse, nitro, drag)
  const boostTopMult = 1 + 0.26 * nitroPowerMult;
  const effectiveMax = p.maxSpeed * speedScale * cheatSpeed * (wantsBoost ? boostTopMult : 1.0) * (car.onShoulder ? 0.86 : 1.0);
  let longAccel = 0;
  car.braking = false;

  if (input.throttle || wantsBoost) {
    const boostMult = wantsBoost ? 1 + 0.62 * nitroPowerMult : 1.0;
    const speedRatio = THREE.MathUtils.clamp(vForward / Math.max(1, effectiveMax), 0, 1.3);
    const torqueCurve = Math.max(0.16, 1 - speedRatio * speedRatio * 0.72);
    longAccel += p.accel * cheatSpeed * boostMult * torqueCurve;
    // Extra forward drift compensation so wide drifts stay fast and exhilarating
    if (car.driftFactor > 0.25 && absSlip > 0.22) {
      longAccel += p.accel * cheatSpeed * (autoDrift ? 0.34 : 0.22) * car.driftFactor;
    }
  }

  if (input.brake) {
    if (vForward > 1.2) {
      longAccel -= p.brake * 1.08;
      car.braking = true;
    } else if (vForward > -15) {
      longAccel -= 22;
    }
  }

  if (input.handbrake && vForward > 3) {
    longAccel -= 7.2;
    car.braking = true;
  }

  // Rolling resistance & aerodynamic drag
  const drag = car.onShoulder ? 0.95 : 0.42;
  const coastDrag = !input.throttle && !wantsBoost && !input.brake ? 0.85 : 0;
  vForward += longAccel * dt;
  vForward *= Math.exp(-(drag + coastDrag) * dt);

  if (vForward > effectiveMax) {
    vForward = THREE.MathUtils.damp(vForward, effectiveMax, 3.2, dt);
  }
  if (vForward < -15) vForward = -15;

  // Lateral grip (sharp in grip, sweeping in drift, loose on handbrake, snappy straighten on release)
  const driftGripEff = p.driftGrip * (autoDrift ? 0.82 : 1.0);
  let latGrip = THREE.MathUtils.lerp(p.grip, driftGripEff, car.driftFactor);
  if (handbrakeSlide) latGrip = Math.min(latGrip, 0.9);
  else if (Math.abs(car.steerSmooth) < 0.14) latGrip = Math.max(latGrip, 4.6);
  if (absSlip > maxSafeSlip) latGrip += 4.6;
  if (car.onShoulder) latGrip *= 0.8;
  const prevVRight = vRight;
  vRight *= Math.exp(-latGrip * dt);

  // Subtle forward retention converting a small piece of scrubbed lateral energy when on throttle
  if ((input.throttle || wantsBoost) && absSlip > 0.2 && vForward > 8) {
    const lost = Math.abs(prevVRight - vRight);
    vForward += lost * 0.14 * p.driftBoostRetention;
  }

  // Reconstruct world velocity
  car.vx = nfx * vForward + nrx * vRight;
  car.vz = nfz * vForward + nrz * vRight;

  // Integrate position
  car.x += car.vx * dt;
  car.z += car.vz * dt;

  // Project onto track spline
  const proj: TrackProjection = spline.project(car.x, car.z, car.segIdx);
  car.segIdx = proj.segIdx;
  car.lateral = proj.lateral;
  car.onShoulder = Math.abs(proj.lateral) > spline.config.roadHalfWidth + 0.4;

  // Guardrail wall collision
  const maxLat = spline.config.roadHalfWidth + spline.config.shoulderWidth - 1.15;
  if (Math.abs(proj.lateral) > maxLat) {
    const sign = Math.sign(proj.lateral);
    const clampedLat = sign * maxLat;
    car.x = proj.closestX + proj.rx * clampedLat;
    car.z = proj.closestZ + proj.rz * clampedLat;
    car.lateral = clampedLat;

    // Outward normal points from center toward wall; inward normal is -sign * right
    const outNx = proj.rx * sign;
    const outNz = proj.rz * sign;
    const outwardSpeed = car.vx * outNx + car.vz * outNz;

    if (outwardSpeed > 0.35) {
      // Soft glide instead of pinball bounce so wall taps never ruin a phone drift
      const restitution = 0.08;
      car.vx -= (1 + restitution) * outwardSpeed * outNx;
      car.vz -= (1 + restitution) * outwardSpeed * outNz;
      const hard = outwardSpeed > 10.5;
      const scrub = activeCheats?.noWallSlow ? 0.995 : hard ? 0.82 : 0.96;
      car.vx *= scrub;
      car.vz *= scrub;

      // Gently align nose along track wall so the car glides instead of getting stuck nose-in
      const wallHeading = spline.headingFromTangent(proj.tx, proj.tz);
      const diff = Math.atan2(Math.sin(wallHeading - car.heading), Math.cos(wallHeading - car.heading));
      if (Math.abs(diff) > 0.2 && Math.abs(diff) < 1.9) {
        car.heading += Math.sign(diff) * Math.min(Math.abs(diff), hard ? 0.36 : 0.14);
      }

      events.wallImpact = {
        strength: THREE.MathUtils.clamp(outwardSpeed / 18, 0.15, 1),
        hard,
        x: car.x + outNx * 0.85,
        z: car.z + outNz * 0.85,
        nx: -outNx,
        nz: -outNz,
      };
    }
  }

  // Refresh local derived state
  car.speed = Math.hypot(car.vx, car.vz);
  car.vForward = car.vx * nfx + car.vz * nfz;
  car.vRight = car.vx * nrx + car.vz * nrz;
  car.slipAngle = car.speed > 2.2 ? Math.atan2(car.vRight, Math.abs(car.vForward) + 0.8) : 0;

  // Suspension body roll, pitch, backfire, wheel spin & authentic counter-steer visual
  const rollStiff = car.perf?.rollStiffness ?? 1;
  const targetRoll = THREE.MathUtils.clamp((-car.vRight * 0.0085 + car.steerSmooth * 0.022) * rollStiff, -0.14, 0.14);
  const targetPitch = THREE.MathUtils.clamp(longAccel * 0.0014 * rollStiff, -0.055, 0.06);
  car.roll = THREE.MathUtils.damp(car.roll, targetRoll, 9.5, dt);
  car.pitch = THREE.MathUtils.damp(car.pitch, targetPitch, 9.0, dt);
  const counterSteer = car.driftFactor * THREE.MathUtils.clamp(-car.slipAngle * 0.72, -0.46, 0.46);
  const targetSteerVis = THREE.MathUtils.clamp(car.steerSmooth * 0.44 + counterSteer, -0.58, 0.58);
  car.steerVisual = THREE.MathUtils.damp(car.steerVisual, targetSteerVis, 14, dt);
  car.wheelSpin -= (car.vForward / 0.35) * dt;

  // Simulated 6/7-speed gearbox & backfire pop on upshift / lift-off
  const prevGear = car.gear;
  const maxGears = car.perf?.maxGears ?? 6;
  const gearRange = maxGears - 0.8;
  const normSpeed = THREE.MathUtils.clamp(car.speed / (p.maxSpeed * cheatSpeed * 1.18), 0, 1);
  const gearFloat = normSpeed * gearRange + 1;
  car.gear = Math.max(1, Math.min(maxGears, Math.floor(gearFloat)));
  const gearLow = (car.gear - 1) / gearRange;
  const gearSpan = 1 / gearRange;
  const rawRpm = car.speed < 1.2 && !input.throttle ? 0.16 : 0.24 + ((normSpeed - gearLow) / gearSpan) * 0.72;
  car.rpmRatio = THREE.MathUtils.damp(car.rpmRatio, THREE.MathUtils.clamp(rawRpm, 0.16, 0.99), 12, dt);

  const popBonus = car.perf?.popcornBonus ?? 0;
  const liftedOff = car.prevThrottle && !input.throttle && car.speed > (26 - popBonus * 8);
  const upshifted = car.gear > prevGear && car.speed > 18;
  if (liftedOff || upshifted) {
    car.backfire = Math.max(car.backfire, Math.min(1.35, (upshifted ? 0.85 : 1.0) + popBonus * 0.35));
  }
  car.backfire = Math.max(0, car.backfire - dt * (5.5 - popBonus * 0.8));
  car.prevThrottle = input.throttle;

  // Wrong-way check
  const forwardDot = nfx * proj.tx + nfz * proj.tz;
  if (car.isPlayer && !car.finished && forwardDot < -0.35 && car.speed > 4) {
    car.wrongWayTimer += dt;
  } else {
    car.wrongWayTimer = Math.max(0, car.wrongWayTimer - dt * 2.5);
  }

  // Strict 4-sector lap & checkpoint progression
  const prevFrac = car.prevS / spline.totalLength;
  const currFrac = proj.s / spline.totalLength;
  if (currFrac >= 0.22 && currFrac < 0.45 && car.checkpoint === 0) car.checkpoint = 1;
  if (currFrac >= 0.45 && currFrac < 0.7 && car.checkpoint === 1) car.checkpoint = 2;
  if (currFrac >= 0.7 && currFrac < 0.92 && car.checkpoint === 2) car.checkpoint = 3;

  // Crossed start/finish forward
  if (!car.finished && prevFrac > 0.82 && currFrac < 0.18 && car.checkpoint >= 3) {
    car.checkpoint = 0;
    car.hitClipsThisLap.clear();
    if (car.lap >= totalLaps) {
      car.finished = true;
      car.finishTime = raceTime;
      events.raceFinished = true;
    } else {
      car.lap += 1;
      events.lapCompleted = true;
    }
  }
  car.prevS = proj.s;
  car.s = proj.s;

  // Continuous progress metric for live race position (handles standing just behind finish line on lap 1)
  const effectiveS = car.lap === 1 && car.checkpoint === 0 && currFrac > 0.82 ? proj.s - spline.totalLength : proj.s;
  car.totalProgress = car.finished
    ? totalLaps * spline.totalLength + (10000 - car.finishTime)
    : (car.lap - 1) * spline.totalLength + effectiveS;

  // Drift scoring & clipping zones
  const angleDeg = THREE.MathUtils.radToDeg(Math.abs(car.slipAngle));
  const activelyDrifting = !car.finished && car.speed > 13 && angleDeg > 11.5 && forwardDot > 0.05;
  car.isDrifting = activelyDrifting;

  if (events.wallImpact?.hard && !activeCheats?.godCombo && car.pendingDriftScore > 0) {
    car.pendingDriftScore = 0;
    car.driftMultiplier = 1;
    car.driftGrace = 0;
    car.driftSign = 0;
    car.driftDuration = 0;
    events.comboLost = true;
  } else if (activelyDrifting) {
    const curSign: -1 | 1 = car.slipAngle >= 0 ? 1 : -1;
    if (car.driftSign !== 0 && car.driftSign !== curSign && car.pendingDriftScore > 180) {
      // Smooth left-to-right drift transition ("перекладка")!
      events.transitioned = true;
      car.pendingDriftScore += 140 * driftCheatMult;
      car.nitro = Math.min(100, car.nitro + 6 * p.nitroRate);
    }
    car.driftSign = curSign;
    car.driftGrace = DRIFT_GRACE_SECONDS;
    car.driftDuration += dt;

    const rate = (angleDeg * 1.45 + car.speed * 1.05) * (car.onShoulder ? 0.6 : 1.0);
    car.pendingDriftScore += rate * dt * 4.8 * driftCheatMult;

    // Multiplier scales cleanly 1..5
    const nextMult =
      car.driftDuration > 11
        ? 5
        : car.driftDuration > 7.2
          ? 4
          : car.driftDuration > 4.0
            ? 3
            : car.driftDuration > 1.7
              ? 2
              : 1;
    car.driftMultiplier = Math.max(car.driftMultiplier, nextMult);

    // Charge nitro while drifting
    if (!car.isBoosting) {
      car.nitro = Math.min(100, car.nitro + (8.5 + angleDeg * 0.22) * p.nitroRate * dt);
    }

    // Check outer drift clipping zones
    if (car.isPlayer) {
      const outerMin = spline.config.roadHalfWidth - 4.0;
      for (const zone of spline.clippingZones) {
        if (car.hitClipsThisLap.has(zone.id)) continue;
        if (proj.segIdx >= zone.startIdx && proj.segIdx <= zone.endIdx) {
          const latSigned = proj.lateral * zone.side;
          if (latSigned >= outerMin - 0.6) {
            car.hitClipsThisLap.add(zone.id);
            car.clipsHit += 1;
            car.pendingDriftScore += 250;
            car.driftMultiplier = Math.min(5, car.driftMultiplier + 1);
            car.driftGrace = DRIFT_GRACE_SECONDS;
            car.nitro = Math.min(100, car.nitro + 18);
            events.clipZoneHit = zone.id;
          }
        }
      }
    }
  } else if (car.pendingDriftScore > 0) {
    car.driftGrace -= dt;
    if (car.driftGrace <= 0 || car.finished) {
      const banked = Math.round(car.pendingDriftScore * car.driftMultiplier);
      car.totalDriftScore += banked;
      car.bestCombo = Math.max(car.bestCombo, banked);
      events.bankedScore = banked;
      events.bankedMultiplier = car.driftMultiplier;
      car.pendingDriftScore = 0;
      car.driftMultiplier = 1;
      car.driftGrace = 0;
      car.driftSign = 0;
      car.driftDuration = 0;
    }
  }

  return events;
}
