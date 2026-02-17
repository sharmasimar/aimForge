import { alphaColor, clamp, type TrainerSettings } from './types';

interface TargetEntity {
  id: number;
  el: HTMLButtonElement;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  spawnedAt: number;
  expiresAt: number | null;
  onPointerDown: (event: PointerEvent) => void;
}

interface SpawnBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface TargetSystemConfig {
  size: number;
  lifetimeMs: number;
  movingTargets: boolean;
  movementSpeed: number;
  spawnPadding: number;
  playZoneTop: number;
  playZoneBottom: number;
  targetColor: string;
  targetGlow: number;
}

export interface TargetHitPayload {
  xNorm: number;
  yNorm: number;
  reactionMs: number;
}

export interface TargetExpirePayload {
  xNorm: number;
  yNorm: number;
  livedMs: number;
}

export class TargetSystem {
  private container: HTMLElement;
  private targets: Map<number, TargetEntity> = new Map();
  private running = false;
  private nextId = 1;

  private containerWidth = 0;
  private containerHeight = 0;

  private config: TargetSystemConfig;

  private onHit: (payload: TargetHitPayload) => void;
  private onExpire: (payload: TargetExpirePayload) => void;

  constructor(
    container: HTMLElement,
    settings: TrainerSettings,
    onHit: (payload: TargetHitPayload) => void,
    onExpire: (payload: TargetExpirePayload) => void,
  ) {
    this.container = container;
    this.config = this.extractConfig(settings);
    this.onHit = onHit;
    this.onExpire = onExpire;

    this.updateDimensions();
    window.addEventListener('resize', this.handleResize);
  }

  public start(): void {
    this.running = true;
    this.updateDimensions();
  }

  public stop(): void {
    this.running = false;
    this.clearAll();
  }

  public dispose(): void {
    this.stop();
    window.removeEventListener('resize', this.handleResize);
  }

  public getActiveCount(): number {
    return this.targets.size;
  }

  public updateSettings(settings: TrainerSettings): void {
    this.config = this.extractConfig(settings);
    this.updateDimensions();
    this.applyConfigToTargets();
    this.keepTargetsInBounds();
  }

  public update(now: number, dt: number): void {
    if (!this.running || this.targets.size === 0) {
      return;
    }

    const bounds = this.getBounds(this.config.size);
    const expiredIds: number[] = [];

    for (const target of this.targets.values()) {
      if (this.config.movingTargets) {
        target.x += (target.vx * dt) / 1000;
        target.y += (target.vy * dt) / 1000;

        if (target.x <= bounds.left) {
          target.x = bounds.left;
          target.vx = Math.abs(target.vx);
        } else if (target.x >= bounds.right - target.size) {
          target.x = bounds.right - target.size;
          target.vx = -Math.abs(target.vx);
        }

        if (target.y <= bounds.top) {
          target.y = bounds.top;
          target.vy = Math.abs(target.vy);
        } else if (target.y >= bounds.bottom - target.size) {
          target.y = bounds.bottom - target.size;
          target.vy = -Math.abs(target.vy);
        }
      }

      if (target.expiresAt !== null && now >= target.expiresAt) {
        expiredIds.push(target.id);
        continue;
      }

      target.el.style.left = `${target.x}px`;
      target.el.style.top = `${target.y}px`;
    }

    for (const id of expiredIds) {
      this.expireTarget(id, now);
    }
  }

  public maintainTargetCount(now: number, desiredCount: number): void {
    if (!this.running) {
      return;
    }

    const safeDesired = clamp(Math.round(desiredCount), 1, 12);

    if (this.targets.size > safeDesired) {
      this.trimOldest(this.targets.size - safeDesired);
    }

    while (this.targets.size < safeDesired) {
      this.spawnTarget(now);
    }
  }

  public clearAll(): void {
    for (const target of this.targets.values()) {
      target.el.removeEventListener('pointerdown', target.onPointerDown);
      if (target.el.parentNode) {
        target.el.parentNode.removeChild(target.el);
      }
    }
    this.targets.clear();
  }

  private extractConfig(settings: TrainerSettings): TargetSystemConfig {
    return {
      size: clamp(settings.targetSize, 16, 140),
      lifetimeMs: clamp(settings.targetLifetime, 0, 5000),
      movingTargets: settings.movingTargets,
      movementSpeed: clamp(settings.movementSpeed, 20, 800),
      spawnPadding: clamp(settings.spawnPadding, 0.03, 0.25),
      playZoneTop: clamp(settings.playZoneTop, 0.05, 0.4),
      playZoneBottom: clamp(settings.playZoneBottom, 0.6, 0.95),
      targetColor: settings.targetColor,
      targetGlow: clamp(settings.targetGlow, 0, 1),
    };
  }

  private handleResize = (): void => {
    this.updateDimensions();
    this.keepTargetsInBounds();
  };

  private updateDimensions(): void {
    this.containerWidth = Math.max(this.container.clientWidth, 1);
    this.containerHeight = Math.max(this.container.clientHeight, 1);
  }

  private getBounds(size: number): SpawnBounds {
    const padX = this.containerWidth * this.config.spawnPadding;
    const topLimit = this.containerHeight * this.config.playZoneTop;
    const bottomLimit = this.containerHeight * this.config.playZoneBottom;

    const left = clamp(padX, 0, Math.max(0, this.containerWidth - size));
    const right = clamp(this.containerWidth - padX, size, this.containerWidth);
    const top = clamp(topLimit, 0, Math.max(0, this.containerHeight - size));
    const bottom = clamp(bottomLimit, size, this.containerHeight);

    return {
      left,
      top,
      right,
      bottom,
    };
  }

  private spawnTarget(now: number): void {
    const id = this.nextId++;
    const size = this.config.size;
    const bounds = this.getBounds(size);
    const position = this.findSpawnPosition(size, bounds);

    const element = document.createElement('button');
    element.className = 'target';
    element.type = 'button';
    element.setAttribute('aria-label', 'target');

    const direction = this.randomDirection(this.config.movementSpeed);
    const onPointerDown = (event: PointerEvent): void => {
      this.handleTargetHit(id, event);
    };

    const target: TargetEntity = {
      id,
      el: element,
      x: position.x,
      y: position.y,
      vx: this.config.movingTargets ? direction.vx : 0,
      vy: this.config.movingTargets ? direction.vy : 0,
      size,
      spawnedAt: now,
      expiresAt: this.config.lifetimeMs > 0 ? now + this.config.lifetimeMs : null,
      onPointerDown,
    };

    element.style.width = `${size}px`;
    element.style.height = `${size}px`;
    element.style.left = `${position.x}px`;
    element.style.top = `${position.y}px`;
    element.style.background = this.config.targetColor;
    element.style.boxShadow = `0 0 24px ${alphaColor(this.config.targetColor, this.config.targetGlow)}`;

    element.addEventListener('pointerdown', onPointerDown);

    this.container.appendChild(element);
    this.targets.set(id, target);
  }

  private randomDirection(speed: number): { vx: number; vy: number } {
    const angle = Math.random() * Math.PI * 2;
    return {
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
    };
  }

  private findSpawnPosition(size: number, bounds: SpawnBounds): { x: number; y: number } {
    const widthRange = Math.max(bounds.right - bounds.left - size, 1);
    const heightRange = Math.max(bounds.bottom - bounds.top - size, 1);

    const minDistanceMultiplier = 0.78;
    const attempts = 28;

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const x = bounds.left + Math.random() * widthRange;
      const y = bounds.top + Math.random() * heightRange;
      const cx = x + size / 2;
      const cy = y + size / 2;

      const hasCollision = Array.from(this.targets.values()).some((existing) => {
        const ex = existing.x + existing.size / 2;
        const ey = existing.y + existing.size / 2;
        const minDist = ((existing.size + size) / 2) * minDistanceMultiplier;
        const dx = ex - cx;
        const dy = ey - cy;
        return dx * dx + dy * dy < minDist * minDist;
      });

      if (!hasCollision) {
        return { x, y };
      }
    }

    return {
      x: bounds.left + Math.random() * widthRange,
      y: bounds.top + Math.random() * heightRange,
    };
  }

  private handleTargetHit(id: number, event: PointerEvent): void {
    event.preventDefault();
    event.stopPropagation();

    if (!this.running) {
      return;
    }

    const target = this.targets.get(id);
    if (!target) {
      return;
    }

    const now = performance.now();
    const payload = {
      xNorm: clamp((target.x + target.size / 2) / this.containerWidth, 0, 1),
      yNorm: clamp((target.y + target.size / 2) / this.containerHeight, 0, 1),
      reactionMs: now - target.spawnedAt,
    };

    this.removeTarget(target);
    this.onHit(payload);
  }

  private expireTarget(id: number, now: number): void {
    const target = this.targets.get(id);
    if (!target) {
      return;
    }

    const payload = {
      xNorm: clamp((target.x + target.size / 2) / this.containerWidth, 0, 1),
      yNorm: clamp((target.y + target.size / 2) / this.containerHeight, 0, 1),
      livedMs: now - target.spawnedAt,
    };

    this.removeTarget(target);
    this.onExpire(payload);
  }

  private removeTarget(target: TargetEntity): void {
    target.el.removeEventListener('pointerdown', target.onPointerDown);
    if (target.el.parentNode) {
      target.el.parentNode.removeChild(target.el);
    }
    this.targets.delete(target.id);
  }

  private trimOldest(excessCount: number): void {
    if (excessCount <= 0) {
      return;
    }

    const oldest = Array.from(this.targets.values())
      .sort((a, b) => a.spawnedAt - b.spawnedAt)
      .slice(0, excessCount);

    for (const target of oldest) {
      this.removeTarget(target);
    }
  }

  private applyConfigToTargets(): void {
    for (const target of this.targets.values()) {
      target.size = this.config.size;
      target.el.style.width = `${target.size}px`;
      target.el.style.height = `${target.size}px`;
      target.el.style.background = this.config.targetColor;
      target.el.style.boxShadow = `0 0 24px ${alphaColor(this.config.targetColor, this.config.targetGlow)}`;

      if (this.config.movingTargets) {
        const nextDirection = this.randomDirection(this.config.movementSpeed);
        target.vx = nextDirection.vx;
        target.vy = nextDirection.vy;
      } else {
        target.vx = 0;
        target.vy = 0;
      }

      target.expiresAt = this.config.lifetimeMs > 0 ? target.spawnedAt + this.config.lifetimeMs : null;
    }
  }

  private keepTargetsInBounds(): void {
    if (this.targets.size === 0) {
      return;
    }

    const bounds = this.getBounds(this.config.size);

    for (const target of this.targets.values()) {
      target.x = clamp(target.x, bounds.left, bounds.right - target.size);
      target.y = clamp(target.y, bounds.top, bounds.bottom - target.size);
      target.el.style.left = `${target.x}px`;
      target.el.style.top = `${target.y}px`;
    }
  }
}
