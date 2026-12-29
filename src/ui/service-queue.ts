export type ServiceCaller = (
  domain: string,
  service: string,
  serviceData?: Record<string, unknown>,
) => Promise<void>;

export interface ServiceCallCommand {
  entityId: string;
  domain: string;
  service: string;
  serviceData: Record<string, unknown>;
  /**
   * When true (explicit idempotent power or slider commands), rapid queued activations
   * replace the trailing coalescable command sharing the same `coalesceKey` (defaults to `entityId`).
   * Non-idempotent custom services default to `false` and execute strictly in FIFO order.
   */
  coalesce?: boolean;
  /**
   * Optional sub-key scoping coalescing to an independent controlled attribute on the same entity
   * (e.g. `light.desk:brightness_pct` vs `light.desk:color_temp_kelvin`).
   */
  coalesceKey?: string;
}

interface QueuedEntry {
  command: ServiceCallCommand;
  caller: ServiceCaller;
  resolvers: Array<{ resolve: () => void; reject: (err: unknown) => void }>;
}

/**
 * Serializes service calls per entity so rapid taps do not overlap in flight.
 * Explicit power-state commands (`coalesce: true`) collapse trailing pending intents
 * to the latest state, while custom/non-idempotent services execute every call in FIFO order.
 */
export class EntityServiceQueue {
  private readonly activeEntities = new Set<string>();
  private readonly queueByEntity = new Map<string, QueuedEntry[]>();
  private readonly onBusyChange?: (busyEntities: ReadonlySet<string>) => void;

  constructor(onBusyChange?: (busyEntities: ReadonlySet<string>) => void) {
    this.onBusyChange = onBusyChange;
  }

  isBusy(entityId: string): boolean {
    return this.activeEntities.has(entityId);
  }

  getBusyEntities(): ReadonlySet<string> {
    return new Set(this.activeEntities);
  }

  enqueue(command: ServiceCallCommand, caller: ServiceCaller): Promise<void> {
    if (!this.activeEntities.has(command.entityId)) {
      return this.runCommand(command, caller);
    }

    return new Promise<void>((resolve, reject) => {
      const queue = this.queueByEntity.get(command.entityId) ?? [];
      const tail = queue[queue.length - 1];
      const tailKey = tail?.command.coalesceKey ?? tail?.command.entityId;
      const nextKey = command.coalesceKey ?? command.entityId;
      if (command.coalesce && tail?.command.coalesce && tailKey === nextKey) {
        tail.command = command;
        tail.caller = caller;
        tail.resolvers.push({ resolve, reject });
      } else {
        queue.push({
          command,
          caller,
          resolvers: [{ resolve, reject }],
        });
        this.queueByEntity.set(command.entityId, queue);
      }
    });
  }

  private async runCommand(command: ServiceCallCommand, caller: ServiceCaller): Promise<void> {
    const { entityId } = command;
    this.activeEntities.add(entityId);
    this.onBusyChange?.(this.activeEntities);

    try {
      await caller(command.domain, command.service, command.serviceData);
    } finally {
      const queue = this.queueByEntity.get(entityId);
      const next = queue?.shift();
      if (next) {
        if (queue && queue.length === 0) {
          this.queueByEntity.delete(entityId);
        }
        void this.runCommand(next.command, next.caller).then(
          () => {
            for (const r of next.resolvers) r.resolve();
          },
          (err) => {
            for (const r of next.resolvers) r.reject(err);
          },
        );
      } else {
        this.activeEntities.delete(entityId);
        this.onBusyChange?.(this.activeEntities);
      }
    }
  }
}
