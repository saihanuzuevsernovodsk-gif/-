import type { CarEntity } from './physics';
import type { TrackSpline } from './trackMath';
import type { InputState } from './types';

export function computeAiInput(
  car: CarEntity,
  spline: TrackSpline,
  playerProgress: number | null,
  out: InputState,
): { speedScale: number } {
  // Look ahead along the track spline to smoothly aim through corners
  const look = car.aiLookahead + car.speed * 0.22;
  const targetSample = spline.sampleAtS(car.s + look);
  const farSample = spline.sampleAtS(car.s + look + 20);

  // Hug slightly inside apex on tighter corners for authentic racing lines
  const avgCurv = (targetSample.curvature + farSample.curvature) * 0.5;
  const apexShift = Math.max(-3.6, Math.min(3.6, avgCurv * 145));
  const lane = Math.max(
    -(spline.config.roadHalfWidth - 2.6),
    Math.min(spline.config.roadHalfWidth - 2.6, car.aiLaneOffset + apexShift),
  );

  const tx = targetSample.x + targetSample.rx * lane;
  const tz = targetSample.z + targetSample.rz * lane;
  const desiredHeading = Math.atan2(-(tx - car.x), -(tz - car.z));
  const headingErr = Math.atan2(
    Math.sin(desiredHeading - car.heading),
    Math.cos(desiredHeading - car.heading),
  );

  out.left = headingErr > 0.08;
  out.right = headingErr < -0.08;

  const sharpness = Math.max(Math.abs(targetSample.curvature), Math.abs(farSample.curvature));
  const cornerSpeed = sharpness > 0.022 ? 28 : sharpness > 0.015 ? 36 : sharpness > 0.01 ? 43 : 60;

  out.brake = car.speed > cornerSpeed + 7;
  out.handbrake = sharpness > 0.019 * car.aiDriftBias && Math.abs(headingErr) > 0.28 && car.speed > 26;
  out.throttle = !out.brake;
  out.nitro = sharpness < 0.006 && Math.abs(headingErr) < 0.14 && car.nitro > 68 && !car.finished;

  // Subtle fair rubber-banding against player to keep races competitive
  let speedScale = car.aiSkill;
  if (playerProgress !== null && !car.finished) {
    const gap = playerProgress - car.totalProgress; // + means player is ahead
    if (gap > 55) speedScale += Math.min(0.11, (gap - 55) / 650);
    else if (gap < -75) speedScale -= Math.min(0.11, (-gap - 75) / 650);
  }
  if (car.finished) {
    speedScale = 0.58;
    out.nitro = false;
  }

  return { speedScale };
}
