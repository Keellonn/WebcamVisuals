import type { FingerName, Point2D } from './handGeometry';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
}

const FINGER_COLORS: Record<FingerName, string> = {
  thumb: 'rgba(255, 186, 120, 0.85)',
  index: 'rgba(139, 240, 255, 0.85)',
  middle: 'rgba(151, 167, 255, 0.85)',
  ring: 'rgba(199, 138, 255, 0.85)',
  pinky: 'rgba(255, 138, 194, 0.85)',
};

export class ParticleSystem {
  private particles: Particle[] = [];
  private readonly maxParticles = 3000;

  updateAndDraw(
    ctx: CanvasRenderingContext2D,
    fingertips: Array<{ finger: FingerName; point: Point2D }>,
    intensity: number,
    deltaTimeSeconds: number,
  ): void {
    const spawnRate = Math.max(0, intensity) * 45;
    const spawnCount = Math.floor(spawnRate * deltaTimeSeconds);
    const spawnRemainder = spawnRate * deltaTimeSeconds - spawnCount;

    fingertips.forEach(({ finger, point }) => {
      for (let index = 0; index < spawnCount; index += 1) {
        this.spawnParticle(point, FINGER_COLORS[finger]);
      }
      if (Math.random() < spawnRemainder) {
        this.spawnParticle(point, FINGER_COLORS[finger]);
      }
    });

    this.particles = this.particles.filter((particle) => {
      particle.life -= deltaTimeSeconds;
      if (particle.life <= 0) {
        return false;
      }

      particle.x += particle.vx * deltaTimeSeconds;
      particle.y += particle.vy * deltaTimeSeconds;
      particle.vy += 14 * deltaTimeSeconds;
      particle.vx *= 0.985;
      particle.vy *= 0.985;
      return true;
    });

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.particles.forEach((particle) => {
      const ageRatio = particle.life / particle.maxLife;
      const radius = particle.size * Math.max(0.2, ageRatio);
      ctx.fillStyle = particle.color.replace('0.85', `${0.15 + ageRatio * 0.55}`);
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, radius, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }

  private spawnParticle(point: Point2D, color: string): void {
    if (this.particles.length >= this.maxParticles) {
      this.particles.shift();
    }

    const drift = 18;
    const lifespan = 0.35 + Math.random() * 0.45;
    this.particles.push({
      x: point.x + (Math.random() - 0.5) * 4,
      y: point.y + (Math.random() - 0.5) * 4,
      vx: (Math.random() - 0.5) * drift,
      vy: (Math.random() - 0.5) * drift - 8,
      size: 2 + Math.random() * 3,
      life: lifespan,
      maxLife: lifespan,
      color,
    });
  }
}
