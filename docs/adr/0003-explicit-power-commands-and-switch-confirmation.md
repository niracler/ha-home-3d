# Explicit Power Commands and Default Confirmation for Switches

Under WebSocket latency or stale UI state, blind `toggle` service calls can invert the user's intended power state, and accidental taps on mains power switches (such as a smart plug powering a desktop PC) risk data loss. Action resolution therefore always expands interactive power controls into explicit `turn_on` or `turn_off` service calls derived from the latest known entity state, disables actions when an entity is missing, unavailable, or unknown, and defaults `switch.*` bindings to require confirmation unless `confirm_control: false` is explicitly set.

## Considered Options

- **Native `toggle` calls**: Simpler to dispatch, but non-idempotent when state updates lag or a user taps twice.
- **Per-device custom `kind` rules (e.g., hardcoding `pc`)**: Duplicates Home Assistant's own entity domains; treating all `switch.*` entities as confirmation-required by default with explicit opt-out is safer and domain-agnostic.
