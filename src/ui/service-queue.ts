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
}

/**
 * Serializes service calls per entity so rapid taps do not overlap in flight.
 * If another command arrives for the same entity while one is already running,
 * only the latest pending command is retained and executed next.
 */
export class EntityServiceQueue {
  private readonly activeEntities = new Set<string>();
  private readonly pendingByEntity = new Map<
    string,
    {
      command: ServiceCallCommand;
      caller: ServiceCaller;
      resolvers: Array<{ resolve: () => void; reject: (err: unknown) => void }>;
    }
  >();
  private readonly onBusyChange?: (busyEntities: ReadonlySet<string>) => void;

  constructor(onBusyChange?: (busyEntities: ReadonlySet<string>) => void) {
    this.onBusyChange = onBusyChange;
  }

  isBusy(entityId: string): boolean {
    return this.activeEntities.has(entityId);
  }

  enqueue(command: ServiceCallCommand, caller: ServiceCaller): Promise<void> {
    if (!this.activeEntities.has(command.entityId)) {
      return this.runCommand(command, caller);
    }

    return new Promise<void>((resolve, reject) => {
      const existing = this.pendingByEntity.get(command.entityId);
      if (existing) {
        // Supersede previous queued intent with the latest command; resolve superseded callers cleanly
        // once the latest intent settles.
        existing.command = command;
        existing.caller = caller;
        existing.resolvers.push({ resolve, reject });
      } else {
        this.pendingByEntity.set(command.entityId, {
          command,
          caller,
          resolvers: [{ resolve, reject }],
        });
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
      const next = this.pendingByEntity.get(entityId);
      if (next) {
        this.pendingByEntity.delete(entityId);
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
