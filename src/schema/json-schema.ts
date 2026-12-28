import { z } from 'zod';
import { dioramaConfigSchema, hakoniwaCardConfigSchema } from './diorama.ts';

export function buildDioramaJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(dioramaConfigSchema, {
    target: 'draft-2020-12',
    io: 'input',
    unrepresentable: 'any',
  });
}

export function buildCardJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(hakoniwaCardConfigSchema, {
    target: 'draft-2020-12',
    io: 'input',
    unrepresentable: 'any',
  });
}
