import test from 'node:test';
import assert from 'node:assert/strict';
import { EntityServiceQueue } from '../src/ui/service-queue.ts';

test('EntityServiceQueue serializes per-entity commands and coalesces rapid superseded taps', async () => {
  const executed: string[] = [];
  const busySnapshots: number[] = [];
  let releaseFirst!: () => void;

  const queue = new EntityServiceQueue((busy) => {
    busySnapshots.push(busy.size);
  });

  const p1 = queue.enqueue(
    { entityId: 'light.a', domain: 'light', service: 'turn_on', serviceData: { entity_id: 'light.a' }, coalesce: true },
    async (_d, service) => {
      executed.push(`start:${service}`);
      await new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      executed.push(`end:${service}`);
    },
  );

  assert.equal(queue.isBusy('light.a'), true);
  assert.deepEqual([...queue.getBusyEntities()], ['light.a']);

  // Two rapid taps while first command is in flight: middle command should be superseded by latest
  const p2 = queue.enqueue(
    { entityId: 'light.a', domain: 'light', service: 'turn_off', serviceData: { entity_id: 'light.a' }, coalesce: true },
    async (_d, service) => {
      executed.push(`ran:${service}`);
    },
  );
  const p3 = queue.enqueue(
    { entityId: 'light.a', domain: 'light', service: 'turn_on', serviceData: { entity_id: 'light.a', brightness: 120 }, coalesce: true },
    async (_d, service, data) => {
      executed.push(`ran:${service}:${String(data?.brightness)}`);
    },
  );

  // Different entity runs concurrently without waiting for light.a
  const pOther = queue.enqueue(
    { entityId: 'light.b', domain: 'light', service: 'turn_off', serviceData: { entity_id: 'light.b' }, coalesce: true },
    async (_d, service) => {
      executed.push(`other:${service}`);
    },
  );

  await pOther;
  assert.deepEqual(executed, ['start:turn_on', 'other:turn_off']);

  releaseFirst();
  await Promise.all([p1, p2, p3]);

  assert.deepEqual(executed, ['start:turn_on', 'other:turn_off', 'end:turn_on', 'ran:turn_on:120']);
  assert.equal(queue.isBusy('light.a'), false);
  assert.equal(queue.getBusyEntities().size, 0);
  assert.ok(busySnapshots.includes(2));
  assert.equal(busySnapshots[busySnapshots.length - 1], 0);
});

test('EntityServiceQueue preserves every non-idempotent custom service activation in FIFO order', async () => {
  const executed: string[] = [];
  let releaseFirst!: () => void;
  const queue = new EntityServiceQueue();

  const p1 = queue.enqueue(
    { entityId: 'media_player.speaker', domain: 'media_player', service: 'media_next_track', serviceData: {} },
    async () => {
      executed.push('next:1');
      await new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
    },
  );
  const p2 = queue.enqueue(
    { entityId: 'media_player.speaker', domain: 'media_player', service: 'media_next_track', serviceData: {} },
    async () => {
      executed.push('next:2');
    },
  );
  const p3 = queue.enqueue(
    { entityId: 'media_player.speaker', domain: 'media_player', service: 'media_next_track', serviceData: {} },
    async () => {
      executed.push('next:3');
    },
  );

  releaseFirst();
  await Promise.all([p1, p2, p3]);
  assert.deepEqual(executed, ['next:1', 'next:2', 'next:3']);
});

test('EntityServiceQueue scopes coalescing by coalesceKey so independent light attributes are preserved', async () => {
  const executed: Array<Record<string, unknown>> = [];
  let releaseFirst!: () => void;
  const queue = new EntityServiceQueue();

  const p1 = queue.enqueue(
    {
      entityId: 'light.desk',
      domain: 'light',
      service: 'turn_on',
      serviceData: { entity_id: 'light.desk', brightness_pct: 20 },
      coalesce: true,
      coalesceKey: 'light.desk:light.turn_on:brightness_pct',
    },
    async (_d, _s, data) => {
      executed.push(data ?? {});
      await new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
    },
  );
  // Rapid brightness updates coalesce together...
  const p2 = queue.enqueue(
    {
      entityId: 'light.desk',
      domain: 'light',
      service: 'turn_on',
      serviceData: { entity_id: 'light.desk', brightness_pct: 55 },
      coalesce: true,
      coalesceKey: 'light.desk:light.turn_on:brightness_pct',
    },
    async (_d, _s, data) => {
      executed.push(data ?? {});
    },
  );
  const p3 = queue.enqueue(
    {
      entityId: 'light.desk',
      domain: 'light',
      service: 'turn_on',
      serviceData: { entity_id: 'light.desk', brightness_pct: 80 },
      coalesce: true,
      coalesceKey: 'light.desk:light.turn_on:brightness_pct',
    },
    async (_d, _s, data) => {
      executed.push(data ?? {});
    },
  );
  // ...while a subsequent color-temperature change queues separately without overwriting brightness=80.
  const p4 = queue.enqueue(
    {
      entityId: 'light.desk',
      domain: 'light',
      service: 'turn_on',
      serviceData: { entity_id: 'light.desk', color_temp_kelvin: 4000 },
      coalesce: true,
      coalesceKey: 'light.desk:light.turn_on:color_temp_kelvin',
    },
    async (_d, _s, data) => {
      executed.push(data ?? {});
    },
  );

  releaseFirst();
  await Promise.all([p1, p2, p3, p4]);
  assert.deepEqual(executed, [
    { entity_id: 'light.desk', brightness_pct: 20 },
    { entity_id: 'light.desk', brightness_pct: 80 },
    { entity_id: 'light.desk', color_temp_kelvin: 4000 },
  ]);
});
